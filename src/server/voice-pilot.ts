import "server-only";
import { setup, storePath, testContact } from "./test-setup.ts";
import { isAbsolute } from "node:path";
import { z } from "zod";
import type { ApprovedCall, DispatchReceipt, Pilot, VoiceCallProvider } from "../domain/voice-call";
import { BolnaVoiceCallProvider, bolnaSettings } from "./providers/bolna.ts";
import { AttemptStore } from "./attempt-store.ts";
import { InvalidCall, parseCallback, sarvamSettings, SarvamVoiceCallProvider, type Settings } from "./providers/voice-call.ts";

type Env = Record<string, string | undefined>;

function deployment(env: Env) {
  return env.NODE_ENV === "production" && env.TOFU_MODE === "live" &&
    env.TOFU_PILOT_DEPLOYMENT === "private-sqlite" && !env.CI && !env.VERCEL && !env.VERCEL_ENV;
}

function target(env: Env) {
  return {
    agent: env.SARVAM_VOICE_AGENT_ID, version: Number(env.SARVAM_VOICE_AGENT_VERSION),
    from: env.SARVAM_VOICE_FROM, webhook: env.SARVAM_VOICE_WEBHOOK_URL,
  };
}

export function executionSettings(env: Env) {
  if (!deployment(env) || env.TOFU_TEST_PROVIDER !== "bolna") throw new Error("Bolna unavailable");
  return bolnaSettings.parse({ key: env.BOLNA_API_KEY, agent: env.BOLNA_AGENT_ID, phone: env.TOFU_TEST_PHONE });
}

function configuration(env: Env, now: number, bolna: boolean) {
  if (!deployment(env) || env.TOFU_LIVE_CALLS_ENABLED !== "true" ||
      env.TOFU_TEST_PROVIDER !== (bolna ? "bolna" : "sarvam") ||
      (bolna && env.BOLNA_LIVE_CALLS !== "true") || env.TOFU_CALL_BUDGET !== "1")
    throw new Error("Calling disabled");
  const settings = bolna ? executionSettings(env) : sarvamSettings.parse({
    ...target(env), org: env.SARVAM_VOICE_ORG_ID, workspace: env.SARVAM_VOICE_WORKSPACE_ID,
    connection: env.SARVAM_VOICE_CONNECTION_ID, key: env.SARVAM_VOICE_API_KEY,
  });
  if (bolna && env.TOFU_SETUP_SHA256 && "phone" in settings) {
    const grant = setup.grant(env,now);
    if (!grant) throw new Error("Test consent required");
    return { settings, path:storePath(env), id:testContact, phone:settings.phone, ...grant };
  }
  const timestamp = z.iso.datetime({ offset: true });
  const start = Date.parse(timestamp.parse(env.TOFU_PILOT_START));
  const end = Date.parse(timestamp.parse(env.TOFU_PILOT_END));
  const path = env.TOFU_ATTEMPT_DB;
  if (!path || !isAbsolute(path) || !Number.isFinite(start + end) ||
      now < start || now >= end || end - start > 900000) throw new Error("Pilot unavailable");
  const id = z.string().regex(/^[a-z][a-z0-9_-]{1,63}$/).parse(env.TOFU_PILOT_CONTACT_ID);
  const phone = "phone" in settings ? settings.phone : z.e164().parse(env.TOFU_PILOT_DESTINATION);
  if ("from" in settings && phone === settings.from) throw new Error("Invalid destination");
  return { settings, path, id, phone, start, end };
}

export function createPilot(env: Env, factory: (settings: Settings) => VoiceCallProvider,
  now: () => number = Date.now): Pilot {
  return guardedPilot(env, now, factory);
}

export function bolnaPilot(env: Env, send: typeof fetch, now: () => number = Date.now) {
  return guardedPilot(env, now, null, send);
}

function guardedPilot(env: Env, now: () => number, factory: ((settings: Settings) => VoiceCallProvider) | null,
  send?: typeof fetch): Pilot {
  const bolna = !!send;
  function allowed(contact: string, destination: string) {
    const config = configuration(env, now(), bolna);
    if (contact !== config.id || destination !== config.phone) throw new Error("Not allowlisted");
    return config;
  }
  return {
    kind: bolna ? "bolna" : undefined,
    available(contact, destination) {
      try {
        const store = new AttemptStore(allowed(contact, destination).path);
        try { return store.unused(); } finally { store.close(); }
      } catch { return false; }
    },

    async dispatch(call: ApprovedCall, recheck: () => void): Promise<DispatchReceipt> {
      const config = allowed(call.contactId, call.destination);
      if (call.limit !== 1 || !call.owner || !call.operator || !call.questions.length ||
          !Number.isFinite(call.expires) || now() >= call.expires) throw new Error("Invalid approval");
      recheck();
      const store = new AttemptStore(config.path);
      try {
        const settings = config.settings;
        const provider = "phone" in settings && send ? new BolnaVoiceCallProvider(settings, send) :
          "from" in settings && factory ? factory(settings) : null;
        if (!provider || (bolna && !call.context)) throw new Error("Invalid provider");
        const correlation = store.reserve(call, now(), bolna ? settings.agent : undefined);
        try {
          recheck();
          const current = allowed(call.contactId, call.destination);
          if (now() >= call.expires || JSON.stringify(config) !== JSON.stringify(current))
            throw new Error("Approval changed");
        } catch {
          store.finish(correlation, "blocked");
          throw new Error("Dispatch blocked");
        }
        try {
          const result = await provider.create({ destination: call.destination, correlation, context:call.context,
            questions: call.questions, disclosures: call.disclosures });
          store.finish(correlation, "submitted", result.providerId);
          return bolna ? { executionId:result.providerId } : "submitted";
        } catch (error) {
          if (error instanceof InvalidCall) {
            store.finish(correlation, "rejected");
            return "rejected";
          }
          // The durable initial state already covers timeout, lost response or failed writeback.
          return "reconcile";
        }
      } finally { store.close(); }
    },
  };
}

export async function lookupExecution(env: Env, access: { owner:string; operator: () => {id:string; expires:number} | null },
  executionId: string, send: typeof fetch) {
  const settings = executionSettings(env);
  const operator = access.operator();
  const path = env.TOFU_SETUP_SHA256 ? storePath(env) : env.TOFU_ATTEMPT_DB;
  if (!operator || operator.expires <= Date.now() || !path) return null;
  const store = new AttemptStore(path);
  try {
    if (!store.ownsExecution(access.owner, operator.id, settings.agent, executionId)) return null;
  } finally { store.close(); }
  const result = await new BolnaVoiceCallProvider(settings, send).retrieve(executionId);
  const current = access.operator();
  if (current?.id !== operator.id || current.expires <= Date.now()) return null;
  return result;
}

export function productionPilot() {
  if (process.env.TOFU_TEST_PROVIDER === "bolna") return bolnaPilot(process.env, fetch);
  return createPilot(process.env, settings => new SarvamVoiceCallProvider(settings, fetch));
}

export async function receiveWebhook(request: Request, env: Env, now = Date.now()) {
  if (!deployment(env) || !env.TOFU_ATTEMPT_DB) return 404;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return 415;
  const limit = 65536;
  if (Number(request.headers.get("content-length")) > limit) return 413;
  if (!request.body) return 400;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  let event;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (size + part.value.length > limit) {
        await reader.cancel();
        return 413;
      }
      bytes.set(part.value, size);
      size += part.value.length;
    }
    const expected = sarvamSettings.pick({ agent:true, version:true, from:true, webhook:true }).parse(target(env));
    event = parseCallback(JSON.parse(new TextDecoder("utf-8", { fatal:true }).decode(bytes.subarray(0,size))), expected);
  } catch { return 400; }
  finally { reader.releaseLock(); }

  // Instant Outbound documents URL + metadata only. Campaign signing does not apply.
  try {
    const store = new AttemptStore(env.TOFU_ATTEMPT_DB);
    try { return store.quarantine(event, now) ? 202 : 409; }
    finally { store.close(); }
  } catch { return 503; }
}
