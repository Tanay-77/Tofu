import { createHash } from "node:crypto";
import { setup as selfTest, setupEnabled } from "../src/server/test-setup.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BolnaVoiceCallProvider } from "../src/server/providers/bolna.ts";
import { initialize, AttemptStore } from "../src/server/attempt-store.ts";
import { bolnaPilot, lookupExecution } from "../src/server/voice-pilot.ts";
import { isTerminal } from "../src/domain/call-result.ts";

const agent = "4ad0a596-a226-4a69-9bb8-ab206e5623ae";
const id = "b12b187e-35db-4490-95c8-6ec413d81468";
const config = { agent, key:"fake-token", phone:"+12025550101" };
const now = Date.parse("2026-12-27T12:00:00Z");
const approved = {
  task:"synthetic", owner:"owner", operator:"operator", revision:3, limit:1, expires:now+30000,
  destination:config.phone, contactId:"paper", questions:["किती वाजता?", "Is GST included?"], disclosures:[],
  context:{business:"Test shop · Pune", requirements:"Epson L3250\nRequired · GST included"},
};
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(),"tofu-bolna-"));
  const path = join(dir,"test.sqlite");
  initialize(path);
  t.after(() => { unlinkSync(path); rmdirSync(dir); });
  return {
    NODE_ENV:"production", TOFU_MODE:"live", TOFU_PILOT_DEPLOYMENT:"private-sqlite",
    TOFU_TEST_PROVIDER:"bolna", TOFU_LIVE_CALLS_ENABLED:"true", BOLNA_LIVE_CALLS:"true",
    BOLNA_API_KEY:config.key, BOLNA_AGENT_ID:agent, TOFU_TEST_PHONE:config.phone,
    TOFU_PILOT_CONTACT_ID:"paper", TOFU_CALL_BUDGET:"1",TOFU_ATTEMPT_DB:path,
    TOFU_PILOT_START:"2026-12-27T11:59:00Z",TOFU_PILOT_END:"2026-12-27T12:04:00Z",
  };
}
const context = {owner:"owner",operator:() => ({id:"operator",expires:Date.now()+30000})};

test("Bolna submits only reviewed context with the default caller and persists task ownership", async t => {
  const env = setup(t);
  const requests = [];
  const send = async (url, init) => {
    requests.push({url,init});
    return Response.json({execution_id:id,status:"queued",message:"done"});
  };
  const pilot = bolnaPilot(env,send,() => now);
  const first = pilot.dispatch(approved, () => {});
  await assert.rejects(pilot.dispatch(approved, () => {}));
  assert.deepEqual(await first,{executionId:id});
  assert.equal(requests.length,1);
  const [{url,init}] = requests;
  assert.equal(url,"https://api.bolna.ai/call");
  assert.equal(init.headers.Authorization,"Bearer fake-token");
  assert.deepEqual(JSON.parse(init.body),{
    agent_id:agent, recipient_phone_number:config.phone,
    user_data:{ business_details:approved.context.business, user_requirements:approved.context.requirements,
      enquiry_questions:"1. किती वाजता?\n2. Is GST included?" },
  });
  const db = new AttemptStore(env.TOFU_ATTEMPT_DB);
  assert.equal(db.inspect().task_id, approved.task);
  assert.equal(db.inspect().provider_id,id);
  db.close();
  assert.equal(await lookupExecution(env,{...context, owner:"other"},id,send),null);
  assert.equal(await lookupExecution(env,{...context, operator:() => null},id,send),null);
  assert.equal(await lookupExecution(env,context,crypto.randomUUID(),send),null);
  assert.equal(requests.length,1);
  env.BOLNA_LIVE_CALLS = "false";
  const result = await lookupExecution(env,context,id,async (url,init) => {
    assert.equal(url,"https://api.bolna.ai/executions/"+id);
    assert.equal(init.method,"GET");
    assert.equal(init.headers.Authorization,"Bearer fake-token");
    return Response.json({id,agent_id:agent,status:"completed",transcript:"Hello"});
  });
  assert.equal(result.transcript,"Hello");
  assert.deepEqual(result.answers,[]);
});

test("Bolna denies arbitrary recipients, development, missing secrets and both kill switches",async t => {
  const env = setup(t);
  let count = 0;
  const send = async () => { count++; throw new Error(); };
  for (const overrides of [{BOLNA_LIVE_CALLS:"false"},{TOFU_LIVE_CALLS_ENABLED:"false"},
    {NODE_ENV:"development"},{NODE_ENV:"test"},{CI:"true"},{VERCEL_ENV:"preview"},
    {BOLNA_AGENT_ID:"not an id"},{BOLNA_API_KEY:""},{TOFU_TEST_PHONE:"+12025550102"}]) {
    await assert.rejects(bolnaPilot({...env,...overrides},send,() => now).dispatch(approved,()=>{}));
  }
  await assert.rejects(bolnaPilot(env,send,()=>now).dispatch({...approved,destination:"+12025550103"},()=>{}));
  assert.equal(count,0);
});

for (const [label, response, state] of [
  ["timeout", () => {throw new DOMException("timeout","TimeoutError");},"reconcile"],
  ["invalid receipt", () => Response.json({status:"queued"}),"reconcile"],
  ["rejected", () => new Response("private",{status:400}),"rejected"],
]) test("no redial on " + label,async t => {
  let count = 0;
  const pilot = bolnaPilot(setup(t), async () => {count++;return response();},()=>now);
  assert.equal(await pilot.dispatch(approved,()=>{}),state);
  await assert.rejects(pilot.dispatch(approved,()=>{}));
  assert.equal(count,1);
});

test("all active and terminal execution states including post-processing",async () => {
  const active = ["scheduled","rescheduled","queued","initiated","ringing","in-progress","call-disconnected"];
  const terminal = ["completed","no-answer","busy","failed","canceled","stopped","error","balance-low"];
  for (const status of [...active,...terminal]) {
    const provider = new BolnaVoiceCallProvider(config,async () => Response.json({
      id,agent_id:agent,status,conversation_duration:0,extracted_data:{price:0},
    }));
    const result = await provider.retrieve(id);
    assert.equal(isTerminal(result.status),terminal.includes(status));
    assert.equal(result.duration,active.includes(status) ? null : 0);
    assert.equal(result.answers.length,active.includes(status) ? 0 : 1);
  }
});

test("minimize results, preserve code-mixed facts and ignore skipped and invalid answers", async () => {
  const provider = new BolnaVoiceCallProvider(config,async () => Response.json({
    id,agent_id:agent,status:"completed",transcript:"कल 7 PM, "+config.phone,summary:"Confirmed",
    telephony_data:{recording_url:"private-recording"}, error_message:"secret",
    extracted_data:{ Enquiry:{
      "Confirmed facts":{subjective:"कल 7 PM",confidence:0.94,status:"completed",reasoning_subjective:"private reasoning"},
      "Unanswered questions":{subjective:"unknown",status:"skipped"},
      "Email":{subjective:"private"},
      "Amount":{subjective:"fabricated",validation:{is_valid:false}},
    },Legacy:false},
  }));
  const result = await provider.retrieve(id);
  assert.equal(result.summary,"Confirmed");
  assert.equal(result.answers[0].answer,"कल 7 PM");
  assert.equal(result.answers.at(-1).answer,"false");
  assert.doesNotMatch(JSON.stringify(result),/private|1202555|fabricated|unknown|secret/);
});

test("fail closed on execution and agent mismatches or unexpected statuses",async () => {
  for (const overrides of [{id:crypto.randomUUID()},{agent_id:crypto.randomUUID()},{status:"guessing"}]) {
    const provider = new BolnaVoiceCallProvider(config,async () => Response.json({id,agent_id:agent,status:"completed",...overrides}));
    await assert.rejects(provider.retrieve(id));
  }
});

test("private self-test provisions once, verifies ownership and never reopens a spent or lost slot", async t => {
  const dir = mkdtempSync(join(tmpdir(),"tofu-setup-"));
  const path = join(dir,"test.sqlite");
  const code = "a".repeat(64);
  const env = { ...setup(t), TOFU_ATTEMPT_DB:path, TOFU_SETUP_SHA256:createHash("sha256").update(code).digest("hex") };
  assert.equal(setupEnabled({...env,NODE_ENV:"development"}),false);
  assert.equal(setupEnabled({...env,VERCEL_ENV:"preview"}),false);
  assert.equal(selfTest.login(env,"b".repeat(64),now),null);
  assert.throws(() => selfTest.update(env,"invalid",now,"status"));
  const cookie = selfTest.login(env,code,now);
  const status = selfTest.update(env,cookie,now,"status");
  assert.equal(status.unused,true);
  assert.equal(status.expires,null);
  assert.equal(status.phone,"•••• 0101");
  assert.equal(JSON.stringify(status).includes(config.phone),false);
  let sends = 0;
  const pilot = bolnaPilot(env,async () => {
    sends++;
    return Response.json({execution_id:id,status:"queued"});
  }, () => now);
  const ready = () => pilot.available("owner-test",config.phone);
  assert.equal(ready(),false);
  selfTest.update(env,cookie,now,"consent");
  assert.equal(ready(),true);
  assert.equal(selfTest.grant(env,now+900000),null);
  assert.equal(selfTest.grant({...env,TOFU_TEST_PHONE:"+12025550102"},now),null);
  selfTest.update(env,cookie,now,"withdraw");
  assert.equal(ready(),false);
  selfTest.update(env,cookie,now,"consent");
  assert.equal(sends,0);
  const call = {...approved,operator:selfTest.operator(env,cookie,now).id,contactId:"owner-test"};
  await pilot.dispatch(call,()=>{});
  assert.equal(selfTest.update(env,cookie,now,"status").unused,false);
  await assert.rejects(pilot.dispatch(call,()=>{}));
  assert.equal(sends,1);
  unlinkSync(path);
  assert.equal(selfTest.update(env,cookie,now,"status").unused,null);
  assert.equal(ready(),false);
  selfTest.update(env,cookie,now,"logout");
  assert.equal(selfTest.operator(env,cookie,now),null);
  assert.equal(selfTest.grant(env,now),null);
  unlinkSync(path+".initialized");
  rmdirSync(dir);
});
