import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { briefSchema } from "../domain/enquiry.ts";
import { directory } from "../domain/discovery.ts";
import { reviewView, type ReviewCommand } from "../domain/review-contract.ts";
import { ReviewService, type Access } from "../domain/review-service.ts";
import { isTerminal } from "../domain/call-result.ts";
import { bolnaSettings, BolnaVoiceCallProvider } from "./providers/bolna.ts";
import { InvalidCall } from "./providers/voice-call.ts";

type Env = Record<string,string | undefined>;
const digest = (value:string) => createHash("sha256").update(value).digest("hex");
const token = /^[0-9a-f]{64}$/;
const savedReview = z.strictObject({
  ticket:z.uuid(), task:z.uuid(), revision:z.int().positive(), expires:z.int(),
  brief:briefSchema.omit({originalRequest:true}), view:reviewView,
}).refine(s => s.ticket === s.view.ticket && s.task === s.view.task &&
  s.revision === s.view.revision && s.expires === Date.parse(s.view.expiresAt));
const status = z.strictObject({
  expires:z.int(), remaining:z.int().min(0).max(10), enabled:z.boolean(), grantId:z.uuid().nullable(),
  start:z.int().nullable(), end:z.int().nullable(), review:savedReview.nullable(),
});
type State = z.infer<typeof status>;
export class SetupFailure extends Error {
  constructor(reason:"configuration"|"migration"|"database"|"connection"|"login") {
    super(reason);
  }
}
function deny(): never { throw new Error("Hosted pilot unavailable"); }

export function hosted(env:Env) {
  return env.NODE_ENV === "production" && !env.CI && env.VERCEL === "1" && env.VERCEL_ENV === "production" &&
    env.TOFU_MODE === "live" && env.TOFU_PILOT_DEPLOYMENT === "supabase" && env.TOFU_TEST_PROVIDER === "bolna";
}

export function hostedPilot(env:Env, send:typeof fetch = fetch) {
  const base = env.SUPABASE_URL?.replace(/\/$/,"");
  const secret = env.SUPABASE_SECRET_KEY;
  const verifier = env.TOFU_SETUP_SHA256;
  if (!hosted(env) || !base || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base) ||
      !secret?.startsWith("sb_secret_") || !verifier || !token.test(verifier))
    throw new SetupFailure("configuration");
  const binding = () => JSON.stringify(["daily-v2",env.TOFU_SETUP_SHA256,env.TOFU_TEST_PHONE,env.BOLNA_AGENT_ID,
    env.VERCEL_DEPLOYMENT_ID,env.SUPABASE_URL]);
  const initial = binding();
  const settings = bolnaSettings.safeParse({key:env.BOLNA_API_KEY,agent:env.BOLNA_AGENT_ID,phone:env.TOFU_TEST_PHONE});
  const armed = () => hosted(env) && binding() === initial && env.TOFU_CALL_BUDGET === "10" &&
    env.TOFU_LIVE_CALLS_ENABLED === "true" && env.BOLNA_LIVE_CALLS === "true";
  const session = (cookie?:string) => cookie && token.test(cookie) ? digest(initial + cookie) : deny();

  async function rpc(op:string, sid:string | null, fields:Record<string,unknown> = {}) {
    const response = await send(base + "/rest/v1/rpc/tofu_pilot_v2", {
      method:"POST", cache:"no-store", redirect:"error", signal:AbortSignal.timeout(5000),
      headers:{apikey:secret!, "Content-Type":"application/json"},
      body:JSON.stringify({p:{...fields,op,session:sid}}),
    }).catch(() => { throw new SetupFailure("connection"); });
    if (response.status === 404) throw new SetupFailure("migration");
    if (response.status === 401 || response.status === 403) throw new SetupFailure("database");
    if (!response.ok) throw new SetupFailure("connection");
    const data:unknown = await response.json();
    if (data === null && op === "login") throw new SetupFailure("login");
    if (data === null) deny();
    return data;
  }
  async function check(op:string, sid:string, fields:Record<string,unknown>) {
    if (await rpc(op,sid,fields) !== true) deny();
  }
  async function read(op:string, sid:string, fields?:Record<string,unknown>) {
    const state = status.parse(await rpc(op,sid,fields));
    if (state.expires <= Date.now()) deny();
    return state;
  }

  return {
    async signedIn(cookie?:string) {
      try { await read("status",session(cookie)); return true; } catch { return false; }
    },
    async setup(action:"status"|"login"|"consent"|"withdraw"|"logout",cookie?:string,code?:string) {
      if (action === "login") {
        if (!code || !token.test(code) || !timingSafeEqual(Buffer.from(digest(code)),Buffer.from(verifier!))) {
          await rpc("login",null);
          deny();
        }
        cookie = randomBytes(32).toString("hex");
      }
      const sid = session(cookie);
      if (action === "logout") {
        await check(action,sid,{});
        return {cookie:"",status:null};
      }
      if (action === "consent" && (!armed() || !settings.success)) deny();
      const s = await read(action,sid);
      const phone = z.e164().safeParse(env.TOFU_TEST_PHONE);
      return {cookie:cookie!,status:{phone:phone.success ? "•••• "+phone.data.slice(-4) : null,
        provider:settings.success,switches:armed() && s.enabled,unused:s.remaining>0,remaining:s.remaining,expires:s.end}};
    },

    async review(cookie:string, ownerId:string, cmd:ReviewCommand) {
      const sid = session(cookie);
      const owner = digest(z.uuid().parse(ownerId));
      const s = await read("read",sid,{owner});
      const saved = s.review;
      const scope = {owner,grantId:s.grantId};
      const valid = (state:State) => state.enabled && state.remaining>0 && state.grantId &&
        state.start !== null && state.start <= Date.now() && state.end !== null &&
        state.end > Date.now() && state.end <= state.expires && state.end-state.start <= 900000;
      const available = (id:string, phone:string) => !!valid(s) && armed() && settings.success &&
        id === "owner-test" && phone === settings.data.phone;
      const service = new ReviewService({find:()=>[]},{
        find(query,now) {
          if (!valid(s) || !settings.success) return [];
          const phone = settings.data.phone;
          const grantedAt = new Date(s.start!).toISOString();
          return directory(()=>[{...query,id:"owner-test",name:"My verified test phone",language:"Ask first",
            updatedAt:grantedAt, phone, verified:true, optedOut:false, consent:{purpose:"automated-enquiry",
              phone, grantedAt, expiresAt:new Date(s.end!).toISOString(),withdrawn:false,evidenceId:s.grantId}}])
            .find(query,now);
        },
      });
      const access:Access = {
        owner,operator:()=>s.expires>Date.now()?{id:sid,expires:s.expires}:null,provider:()=>null,
        pilot:{kind:"bolna",available,async dispatch(call,recheck) {
          if (!saved?.view.canApprove || !settings.success || !available(call.contactId,call.destination) ||
              call.limit!==1 || !call.context || call.owner!==owner || call.operator!==sid) deny();
          recheck();
          const key = randomUUID();
          const claim = {...scope,key};
          await check("claim",sid,{...claim,review:saved,approval:digest(JSON.stringify(call)),deadline:call.expires});
          // A committed reservation is never released, even on a lost SQL or carrier response.
          try {
            await check("verify",sid,claim);
            if (!available(call.contactId,call.destination) || Date.now()>=call.expires) return "reconcile";
            const bolna = new BolnaVoiceCallProvider(settings.data,send);
            const result = await bolna.create({destination:call.destination,context:call.context,
              questions:call.questions,disclosures:call.disclosures,correlation:key});
            await check("finish",sid,{...claim,execution:result.providerId});
            return {executionId:result.providerId};
          } catch (error) {
            if (error instanceof InvalidCall) {
              await check("finish",sid,claim);
              return "rejected";
            }
            return "reconcile";
          }
        }},
      };
      const brief = cmd.type==="open" ? cmd.brief : saved ? {...saved.brief,originalRequest:"Reviewed enquiry"} : deny();
      if (cmd.type!=="open") service.resume(access,brief,saved!.view);
      if (cmd.type==="approve-live") return service.approveLive(access,cmd);
      const view = service.execute(access,cmd);
      const review = view && !view.result ? savedReview.parse({
        ticket:view.ticket,task:view.task,revision:view.revision,expires:Date.parse(view.expiresAt),
        brief:briefSchema.omit({originalRequest:true}).strip().parse({...brief,area:view.area}),view,
      }) : undefined;
      await check(cmd.type==="open"?"open":"save",sid,{...scope,previous:saved?.ticket,review});
      return view;
    },

    async lookup(cookie:string,ownerId:string,id:string) {
      if (!settings.success) deny();
      const sid = session(cookie);
      const scope = {owner:digest(z.uuid().parse(ownerId)),execution:z.uuid().parse(id)};
      await check("lookup",sid,scope);
      const result = await new BolnaVoiceCallProvider(settings.data,send).retrieve(id);
      const outcome = isTerminal(result.status) ? result.status : undefined;
      await check("result",sid,{...scope,outcome,duration:result.duration,
        answered:result.answers.some(a=>a.answer!==null)});
      return result;
    },
  };
}
