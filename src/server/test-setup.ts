import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { z } from "zod";
import { AttemptStore, initialize } from "./attempt-store.ts";
import { bolnaSettings } from "./providers/bolna.ts";

type Env = Record<string, string | undefined>;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const token = /^[a-f0-9]{64}$/;
export const sessionSeconds = 3600;
export const testContact = "owner-test";

export function setupEnabled(env: Env) {
  return env.NODE_ENV === "production" && !env.CI && !env.VERCEL && !env.VERCEL_ENV &&
    env.TOFU_MODE === "live" && env.TOFU_PILOT_DEPLOYMENT === "private-sqlite" &&
    env.TOFU_TEST_PROVIDER === "bolna" && token.test(env.TOFU_SETUP_SHA256 ?? "");
}

export function storePath(env: Env) {
  const path = env.TOFU_ATTEMPT_DB || join(homedir(), ".tofu", "pilot.sqlite");
  if (!isAbsolute(path)) throw new Error("Invalid storage path");
  return path;
}

// Only authenticated setup can provision storage. Dispatch never creates or replaces a file.
function provision(path: string) {
  mkdirSync(dirname(path), { recursive:true, mode:0o700 });
  const marker = path + ".initialized";
  if (!existsSync(marker)) {
    closeSync(openSync(marker, "wx", 0o600));
    if (!existsSync(path)) initialize(path);
  }
  const store = new AttemptStore(path);
  try { return store.unused(); } finally { store.close(); }
}

type Grant = { evidenceId:string; binding:string; start:number; end:number };
type Session = { id:string; expires:number; verifier:string; grant?:Grant };
const binding = (env: Env) => digest(JSON.stringify([env.TOFU_TEST_PHONE, env.BOLNA_AGENT_ID, storePath(env)]));

// One private host and one operator. Logout, restart and a new login all revoke consent.
export class TestSetup {
  private session?: Session;
  private attempts = 0;
  private reset = 0;

  login(env: Env, code: string, now: number) {
    if (!setupEnabled(env)) return null;
    if (now >= this.reset) { this.attempts = 0; this.reset = now + 60000; }
    if (++this.attempts > 5 || !token.test(code) ||
        !timingSafeEqual(Buffer.from(digest(code)), Buffer.from(env.TOFU_SETUP_SHA256!))) return null;
    const cookie = randomBytes(32).toString("hex");
    this.session = { id:digest(cookie), expires:now + sessionSeconds * 1000, verifier:env.TOFU_SETUP_SHA256! };
    return cookie;
  }

  private active(env: Env, now: number) {
    const s = this.session;
    return s && setupEnabled(env) && s.verifier === env.TOFU_SETUP_SHA256 && now < s.expires ? s : null;
  }

  operator(env: Env, cookie: string | undefined, now: number) {
    const s = this.active(env, now);
    return s && cookie && token.test(cookie) && digest(cookie) === s.id ? {id:s.id, expires:s.expires} : null;
  }

  grant(env: Env, now: number) {
    const g = this.active(env,now)?.grant;
    return g && now >= g.start && now < g.end && g.binding === binding(env) ? g : null;
  }

  update(env: Env, cookie: string, now: number, action: "status" | "consent" | "withdraw" | "logout") {
    const s = this.session;
    if (!s || !this.operator(env,cookie,now)) throw new Error("Unauthorized");
    if (action === "logout") { this.session = undefined; return null; }
    if (action === "withdraw") delete s.grant;
    const phone = z.e164().safeParse(env.TOFU_TEST_PHONE);
    const provider = bolnaSettings.safeParse({ key:env.BOLNA_API_KEY, agent:env.BOLNA_AGENT_ID, phone:phone.data }).success;
    const switches = env.BOLNA_LIVE_CALLS === "true" && env.TOFU_LIVE_CALLS_ENABLED === "true" &&
      env.TOFU_CALL_BUDGET === "1";
    let unused: boolean | null = null;
    try { unused = provision(storePath(env)); } catch { /* Storage failure blocks consent. */ }
    if (action === "consent") {
      if (!unused || !provider || !switches) throw new Error("Setup incomplete");
      s.grant = { evidenceId:randomUUID(), binding:binding(env), start:now, end:Math.min(now+900000,s.expires) };
    }
    return { phone:phone.success ? "•••• " + phone.data.slice(-4) : null, provider, switches, unused,
      expires: this.grant(env,now)?.end ?? null };
  }
}

const state = globalThis as typeof globalThis & { tofuSetup?: TestSetup };
export const setup = state.tofuSetup ??= new TestSetup();
