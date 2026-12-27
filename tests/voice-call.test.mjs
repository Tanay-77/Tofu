import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, unlinkSync, rmdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fixture from "./fixtures/instant-outbound.json" with { type: "json" };
import { createPilot, receiveWebhook } from "../src/server/voice-pilot.ts";
import { initialize, AttemptStore } from "../src/server/attempt-store.ts";
import { MockVoiceCallProvider, SarvamVoiceCallProvider, parseCallback } from "../src/server/providers/voice-call.ts";

const time = Date.parse("2026-12-27T10:00:00Z");
const approved = {
  owner:"browser", operator:"operator", task:"task", revision:1, contactId:"paper", limit:1,
  destination:fixture.request.user_config.user_phone_number, expires:time+30000,
  questions:["Is it available?"], disclosures:["Epson L3250"],
};
const settings = {
  org:"fiction-org", workspace:"fiction-workspace", agent:"fiction-agent", version:3,
  connection:"fiction-connection", key:"placeholder", webhook:fixture.request.webhook_config.url,
  from:fixture.request.app_config.connection_config.agent_phone_number,
};
const noop = () => {};

function setup(t, transport) {
  const dir = mkdtempSync(join(tmpdir(),"tofu-test-"));
  const path = join(dir, "test.sqlite");
  t.after(() => {
    if (existsSync(path)) unlinkSync(path);
    rmdirSync(dir);
  });
  initialize(path);
  const env = {
    NODE_ENV:"production", TOFU_MODE:"live", TOFU_PILOT_DEPLOYMENT:"private-sqlite",
    TOFU_LIVE_CALLS_ENABLED:"true", TOFU_TEST_PROVIDER:"sarvam", TOFU_CALL_BUDGET:"1",
    TOFU_PILOT_START:"2026-12-27T09:59:00Z", TOFU_PILOT_END:"2026-12-27T10:04:00Z",
    TOFU_PILOT_CONTACT_ID:"paper", TOFU_PILOT_DESTINATION:approved.destination, TOFU_ATTEMPT_DB:path,
    SARVAM_VOICE_API_KEY:settings.key, SARVAM_VOICE_ORG_ID:settings.org, SARVAM_VOICE_WORKSPACE_ID:settings.workspace,
    SARVAM_VOICE_AGENT_ID:settings.agent, SARVAM_VOICE_AGENT_VERSION:"3", SARVAM_VOICE_CONNECTION_ID:settings.connection,
    SARVAM_VOICE_FROM:settings.from, SARVAM_VOICE_WEBHOOK_URL:settings.webhook,
  };
  const mock = new MockVoiceCallProvider();
  const pilot = createPilot(env, config => transport ? new SarvamVoiceCallProvider(config, transport) : mock, () => time);
  const inspect = () => {
    const store = new AttemptStore(path);
    try { return store.inspect(); } finally { store.close(); }
  };
  function event(extra = {}) {
    const row = inspect();
    return { ...fixture.callback, attempt_id:row.provider_id ?? fixture.response.attempt_id,
      webhook_config:{ url:settings.webhook, metadata:{ tofu_attempt:row.id } }, ...extra };
  }
  function deliver(payload, at = time+1000, type = "application/json") {
    return receiveWebhook(new Request(settings.webhook, { method:"POST", headers:{ "Content-Type":type },
      body:typeof payload === "string" ? payload : JSON.stringify(payload) }), env, at);
  }
  return { env, mock, pilot, inspect, event, deliver, path };
}

test("documented v1 request and response contract through injected offline transport", async () => {
  const provider = new SarvamVoiceCallProvider(settings, async (url, init) => {
    assert.equal(url, "https://apps.sarvam.ai/api/outbounds/v1/orgs/fiction-org/workspaces/fiction-workspace/outbounds");
    assert.equal(init.headers["X-API-Key"], "placeholder");
    assert.equal(init.redirect, "error");
    assert.deepEqual(JSON.parse(init.body), fixture.request);
    return Response.json(fixture.response);
  });
  assert.deepEqual(await provider.create({ ...approved, correlation:fixture.request.webhook_config.metadata.tofu_attempt }),
    { providerId:"fiction-attempt" });
});

test("reserve before transport, one atomic slot for concurrent clicks and restarts", async t => {
  let count = 0;
  const s = setup(t, async () => {
    count++;
    assert.equal(s.inspect().state, "reconcile");
    return Response.json(fixture.response);
  });
  const first = s.pilot.dispatch(approved, noop);
  await assert.rejects(s.pilot.dispatch(approved, noop));
  assert.equal(await first,"submitted");
  assert.equal(s.inspect().provider_id, "fiction-attempt");
  const restarted = createPilot(s.env, () => s.mock, () => time);
  await assert.rejects(restarted.dispatch({ ...approved, task:"another" }, noop));
  assert.equal(s.mock.requests.length,0);
  assert.equal(count,1);
  assert.throws(() => initialize(s.path));
});

test("no dispatch without persistent storage", async t => {
  const s = setup(t);
  unlinkSync(s.path);
  assert.equal(s.pilot.available("paper",approved.destination), false);
  await assert.rejects(s.pilot.dispatch(approved, noop));
  assert.equal(existsSync(s.path),false);
  assert.equal(s.mock.requests.length,0);
});

test("reject wrong recipient, expired approval, bad budget, disabled mode and preview", async t => {
  const s = setup(t);
  for (const edit of [{ contactId:"forged" },{ destination:"+12025550102" },{ expires:time },{ limit:2 }])
    await assert.rejects(s.pilot.dispatch({ ...approved, ...edit }, noop));
  for (const change of [{ TOFU_CALL_BUDGET:"2" },{ NODE_ENV:"development" },{ VERCEL_ENV:"preview" },
    { CI:"true" },{ TOFU_LIVE_CALLS_ENABLED:"false" },{ SARVAM_VOICE_API_KEY:"" },
    { TOFU_PILOT_END:"2026-12-27T09:59:59Z" }]) {
    const pilot = createPilot({ ...s.env,...change }, () => s.mock, () => time);
    await assert.rejects(pilot.dispatch(approved,noop));
  }
  assert.equal(s.inspect(),undefined);
  assert.equal(s.mock.requests.length,0);
});

test("kill switch after durable claim prevents handoff", async t => {
  const s = setup(t);
  await assert.rejects(s.pilot.dispatch(approved, () => {
    if (s.inspect()) s.env.TOFU_LIVE_CALLS_ENABLED = "false";
  }));
  assert.equal(s.inspect().state,"blocked");
  assert.equal(s.mock.requests.length,0);
});

for (const [reason, reply, expected] of [
  ["lost response", () => { throw new DOMException("lost","TimeoutError"); }, "reconcile"],
  ["malformed success", () => Response.json({ attempt_id:"" }), "reconcile"],
  ["provider unavailable", () => new Response(null,{status:503}), "reconcile"],
  ["validation rejection", () => new Response(null,{status:422}), "rejected"],
]) test(reason + " spends the budget without retry", async t => {
  let count = 0;
  const s = setup(t, async () => { count++; return reply(); });
  assert.equal(await s.pilot.dispatch(approved, noop),expected);
  assert.equal(s.inspect().state,expected);
  await assert.rejects(s.pilot.dispatch(approved, noop));
  assert.equal(count,1);
  if (reason === "lost response") {
    assert.equal(await s.deliver(s.event(),time+120000),202);
    assert.equal(s.inspect().state,"reconcile");
    assert.equal(s.inspect().provider_id,null);
  }
});

for (const status of ["busy","failed","no_answer","connected"]) {
  test(status + " is quarantined, replay rejected, no transcript or raw phone persisted", async t => {
    const s = setup(t);
    await s.pilot.dispatch(approved,noop);
    const event = s.event({status, interaction_transcript:[{role:"agent",en_text:"private-text"}],
      failure_reason:"private-reason" });
    assert.equal(await s.deliver(event),202);
    assert.equal(await s.deliver(event),409);
    const row = s.inspect();
    assert.equal(row.state,"submitted");
    assert.equal(row.unverified_outcome,status);
    assert.doesNotMatch(JSON.stringify(row),/private-|1202555/);
    if (status !== "connected") assert.equal(row.unverified_answers,"{}");
  });
}

test("bad media, schema, stale and mismatched updates cannot consume a valid callback", async t => {
  const s = setup(t);
  await s.pilot.dispatch(approved,noop);
  assert.equal(await s.deliver("{}", time, "text/plain"),415);
  assert.equal(await s.deliver("x".repeat(65537)),413);
  for (const data of ["{",{},s.event({ app_version:4 }),s.event({status:"ringing"}),
    s.event({ final_agent_variables:[] }),s.event({ channel_info:null })]) assert.equal(await s.deliver(data),400);
  assert.equal(await s.deliver(s.event({attempt_id:"different"})),409);
  assert.equal(await s.deliver(s.event({ webhook_config:{url:settings.webhook,metadata:{tofu_attempt:crypto.randomUUID()}} })),409);
  assert.equal(await s.deliver(s.event(),time+3600000),409);
  assert.equal(await s.deliver(s.event(),time+600000),202);
});

test("connected without usable facts stays incomplete and variables cannot issue commands", () => {
  for (const variables of [null,{}, {total_paise:"100.50",available:"yes",dial:"now"},
    {total_paise:-1}, {available:true,stop_requested:true}]) {
    assert.equal(parseCallback({ ...fixture.callback,final_agent_variables:variables },settings).status,"incomplete");
  }
  const safe = parseCallback({ ...fixture.callback,final_agent_variables:{available:false,total_paise:0,question:"redial"} },settings);
  assert.deepEqual(safe.answers,{ available:false,totalPaise:0 });
});
