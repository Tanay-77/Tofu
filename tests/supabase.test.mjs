import {before,after,beforeEach,test} from "node:test";
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {hostedPilot,hosted} from "../src/server/supabase-pilot.ts";

const db = new PGlite();
const sql = readFileSync(new URL("../supabase/migrations/202612270002_daily_budget.sql",import.meta.url),"utf8");
const code = "a".repeat(64), owner = randomUUID(), agent = randomUUID(), id = randomUUID();
const config = {
  NODE_ENV:"production", VERCEL:"1", VERCEL_ENV:"production", TOFU_MODE:"live",
  TOFU_PILOT_DEPLOYMENT:"supabase", TOFU_TEST_PROVIDER:"bolna", TOFU_CALL_BUDGET:"10",
  TOFU_LIVE_CALLS_ENABLED:"true", BOLNA_LIVE_CALLS:"true", BOLNA_AGENT_ID:agent,
  BOLNA_API_KEY:"fixture", TOFU_TEST_PHONE:"+12025550101", SUPABASE_SECRET_KEY:"sb_secret_fixture",
  SUPABASE_URL:"https://fictional.supabase.co",TOFU_SETUP_SHA256:createHash("sha256").update(code).digest("hex"),
};
const open = {type:"open",brief:{
  originalRequest:"private draft",subject:"Tailor",facts:{category:"general",service:"Alterations"},
  sourceLanguage:"English",responseLanguage:"English",timezone:"Asia/Kolkata",area:"Pune",
  intent:"price",date:null,timeWindow:null,mandatory:["3 cm"],preferences:[],
  maximumContacts:2,allowedActions:["enquiry"],needsDate:false,needsTime:false,
}};
const ref = ({task,ticket,revision})=>({task,ticket,revision});
const approve = v=>({type:"approve-live",confirm:true,...ref(v)});
let calls, fault;
before(async()=>{
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(sql);
});
after(async()=>{await db.close();});
beforeEach(async()=>{
  calls=0;
  fault="";
  await db.exec("reset role; truncate tofu_private.attempt,tofu_private.pilot; insert into tofu_private.pilot default values; set role service_role;");
});
async function send(url,init) {
  if (url===config.SUPABASE_URL+"/rest/v1/rpc/tofu_pilot_v2") {
    assert.equal(init.headers.apikey,config.SUPABASE_SECRET_KEY);
    assert.equal(init.headers.Authorization,undefined);
    assert.ok(!init.body.includes(config.TOFU_TEST_PHONE) && !init.body.includes("private draft"));
    const {p}=JSON.parse(init.body);
    if (p.op==="claim" && fault==="offline") throw new Error("down");
    if (p.op==="verify" && fault==="withdraw") await db.exec("update tofu_private.pilot set grant_id=null");
    const r=await db.query("select public.tofu_pilot_v2($1::jsonb) as result",[JSON.stringify(p)]);
    return Response.json(r.rows[0].result);
  }
  if (url==="https://api.bolna.ai/executions/"+id)
    return Response.json({id,agent_id:agent,status:"completed",transcript:"Test only",extracted_data:{price:123}});
  assert.equal(url,"https://api.bolna.ai/call");
  calls++;
  assert.equal((await db.query("select state from tofu_private.attempt order by created_at desc")).rows[0].state,"sending");
  const payload=JSON.parse(init.body);
  assert.equal(payload.recipient_phone_number,config.TOFU_TEST_PHONE);
  assert.match(payload.user_data.enquiry_questions,/3 cm/);
  if (fault==="timeout") throw new Error("timeout");
  return Response.json({execution_id:calls===1?id:randomUUID(),status:"queued"});
}
const server = (extra={})=>hostedPilot({...config,...extra},send);
async function ready(){
  const {cookie,status}=await server().setup("login",undefined,code);
  assert.equal(status.phone,"•••• 0101");
  assert.equal(status.expires,null);
  await server().setup("consent",cookie);
  const view=await server().review(cookie,owner,open);
  assert.equal(view.canApprove,true);
  assert.equal(calls,0);
  return {cookie,view};
}
test("migration locks down SQL and preview, CI and development cannot run the hosted pilot",async()=>{
  for (const extra of [{VERCEL_ENV:"preview"},{CI:"1"},{NODE_ENV:"development"},{TOFU_MODE:"demo"}])
    assert.equal(hosted({...config,...extra}),false);
  for(const role of ["anon","authenticated"]) {
    await db.exec("set role "+role);
    await assert.rejects(db.query("select public.tofu_pilot_v2('{}')"));
    await assert.rejects(db.query("select * from tofu_private.pilot"));
  }
});
test("hosted setup refuses bad login, missing consent, stale session and kill switches",async()=>{
  await assert.rejects(server().setup("login",undefined,"b".repeat(64)));
  const {cookie}=await server().setup("login",undefined,code);
  assert.equal((await server().review(cookie,owner,open)).canApprove,false);
  await assert.rejects(server({BOLNA_LIVE_CALLS:"false"}).setup("consent",cookie));
  await server().setup("logout",cookie);
  assert.equal(await server().signedIn(cookie),false);
  assert.equal(calls,0);
});
test("separate instances preserve review and enforce one claim, ownership, edits and no budget reset",async()=>{
  const {cookie,view}=await ready();
  await assert.rejects(server().review(cookie,randomUUID(),approve(view)));
  const edited=await server().review(cookie,owner,{type:"area",...ref(view),area:"Delhi"});
  await assert.rejects(server().review(cookie,owner,approve(view)));
  const current=await server().review(cookie,owner,{type:"select",...ref(edited),selected:["owner-test"]});
  assert.match(current.questions.join(" "),/Delhi/);
  const results=await Promise.allSettled([1,2].map(()=>server().review(cookie,owner,approve(current))));
  assert.equal(results.filter(r=>r.status==="fulfilled" && r.value.executionId===id).length,1);
  assert.equal(calls,1);
  await assert.rejects(server().lookup(cookie,randomUUID(),id));
  assert.equal((await server().lookup(cookie,owner,id)).status,"completed");
  await db.exec("reset role");
  await db.exec(sql);
  const row=(await db.query("select * from tofu_private.attempt")).rows[0];
  assert.equal(row.answered,true);
  assert.ok(!JSON.stringify(row).includes("Test only"));
  assert.equal((await server().setup("status",cookie)).status.remaining,9);
});
test("superseded grants, forged approvals, disabled switches and changed phone fail closed",async()=>{
  const {cookie,view}=await ready();
  await assert.rejects(server().review(cookie,owner,{...approve(view),phone:"+12025550102"}));
  for (const extra of [{TOFU_CALL_BUDGET:"1"},{TOFU_CALL_BUDGET:"11"},{TOFU_LIVE_CALLS_ENABLED:"false"},{BOLNA_LIVE_CALLS:"false"},{TOFU_TEST_PHONE:"+12025550102"}])
    await assert.rejects(server(extra).review(cookie,owner,approve(view)));
  await server().setup("withdraw",cookie);
  await server().setup("consent",cookie);
  await assert.rejects(server().review(cookie,owner,approve(view)));
  assert.equal(calls,0);
});
for (const error of ["offline","withdraw","timeout"]) test("claim safety on "+error,async()=>{
  const {cookie,view}=await ready();
  fault=error;
  const go=()=>server().review(cookie,owner,approve(view));
  if (error==="offline") await assert.rejects(go());
  else {
    assert.equal((await go()).dispatchState,"reconcile");
    await assert.rejects(go());
  }
  assert.equal(calls,error==="timeout"?1:0);
});

test("database stop, expired grant and expired session prevent dispatch across instances",async()=>{
  const {cookie,view}=await ready();
  await db.exec("update tofu_private.pilot set enabled=false");
  await assert.rejects(server().review(cookie,owner,approve(view)));
  await db.exec("update tofu_private.pilot set enabled=true, grant_end=1");
  await assert.rejects(server().review(cookie,owner,approve(view)));
  await db.exec("update tofu_private.pilot set session_end=1");
  assert.equal(await server().signedIn(cookie),false);
  await assert.rejects(server().setup("consent",cookie));
  assert.equal(calls,0);
});

test("simulating invalidates the live ticket without spending the slot",async()=>{
  const {cookie,view}=await ready();
  const demo=await server().review(cookie,owner,{type:"simulate",...ref(view)});
  assert.equal(demo.result.length,1);
  await assert.rejects(server().review(cookie,owner,approve(view)));
  assert.equal((await server().setup("status",cookie)).status.unused,true);
  assert.equal(calls,0);
});

test("ten separate approvals share the IST budget and the eleventh cannot dispatch",async()=>{
  const {cookie,view}=await ready();
  const remaining=async()=> (await server().setup("status",cookie)).status.remaining;
  assert.equal(await remaining(),10);
  for(let n=1;n<=10;n++){
    const next=n===1?view:await server().review(cookie,owner,open);
    assert.equal(next.canApprove,true);
    const results=await Promise.allSettled([1,2].map(()=>server().review(cookie,owner,approve(next))));
    assert.equal(results.filter(r=>r.status==="fulfilled" && r.value.executionId).length,1);
    assert.equal(await remaining(),10-n);
  }
  const blocked=await server().review(cookie,owner,open);
  assert.equal(blocked.canApprove,false);
  await assert.rejects(server().review(cookie,owner,approve(blocked)));
  await assert.rejects(server().setup("consent",cookie));
  assert.equal(calls,10);
  assert.equal((await server().lookup(cookie,owner,id)).status,"completed");
  const rows=(await db.query("select outcome from tofu_private.attempt order by ordinal")).rows;
  assert.deepEqual(rows.map(r=>r.outcome),["completed",...Array(9).fill(null)]);
  const nextLogin=await server().setup("login",undefined,code);
  assert.equal(nextLogin.status.remaining,0);
});

test("midnight IST separates daily budgets and preserves prior attempts",async()=>{
  const {cookie,view}=await ready();
  await server().review(cookie,owner,approve(view));
  await db.exec("update tofu_private.attempt set created_at='2025-01-01T18:29:59.999Z'");
  const day=async()=> (await db.query("select budget_day::text as day from tofu_private.attempt")).rows[0].day;
  assert.equal(await day(),"2025-01-01");
  await db.exec("update tofu_private.attempt set created_at='2025-01-01T18:30:00Z'");
  assert.equal(await day(),"2025-01-02");
  assert.equal((await server().setup("status",cookie)).status.remaining,10);
  const fresh=await server().review(cookie,owner,open);
  await server().review(cookie,owner,approve(fresh));
  assert.equal((await server().setup("status",cookie)).status.remaining,9);
  assert.equal((await db.query("select * from tofu_private.attempt")).rows.length,2);
});

test("upgrading a spent singleton preserves the attempt and counts it today",async()=>{
  const legacy=new PGlite();
  try {
    await legacy.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    await legacy.exec(readFileSync(new URL("../supabase/migrations/202612270001_tofu_pilot.sql",import.meta.url),"utf8"));
    await legacy.exec(`insert into tofu_private.attempt(dispatch_key,task,revision,owner_hash,session_hash,grant_id,approval_hash,deadline,state)
      values(gen_random_uuid(),gen_random_uuid(),1,'owner','session',gen_random_uuid(),'digest',1,'reconcile');`);
    await legacy.exec(sql);
    await legacy.exec(sql);
    const res=await legacy.query("select public.tofu_pilot_v2(jsonb_build_object('op','login','session',repeat('a',64))) as info");
    assert.equal(res.rows[0].info.remaining,9);
    assert.equal((await legacy.query("select state from tofu_private.attempt")).rows[0].state,"reconcile");
  } finally {await legacy.close();}
});

test("login diagnosis separates configuration, migration, database and throttling without provider details",async()=>{
  assert.throws(()=>server({TOFU_SETUP_SHA256:""}),{message:"configuration"});
  for(const [status,message] of [[404,"migration"],[403,"database"],[401,"database"],[503,"connection"]]){
    const offline=hostedPilot(config,async()=>new Response("private details",{status}));
    await assert.rejects(offline.setup("login",undefined,code),{message});
    await assert.rejects(offline.setup("login",undefined,"b".repeat(64)),{message});
  }
  for(let n=0;n<5;n++) await assert.rejects(server().setup("login",undefined,"b".repeat(64)),{message:"login"});
  await assert.rejects(server().setup("login",undefined,code),{message:"login"});
  assert.equal(calls,0);
});
