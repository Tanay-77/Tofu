import { expect, test } from "@playwright/test";
import { directory, listings, type Participant } from "../src/domain/discovery";
import { ReviewService, type Access, type TestProvider } from "../src/domain/review-service";
import type { Reference, ReviewView } from "../src/domain/review-contract";
import type { Brief } from "../src/domain/enquiry";

const brief: Brief = {
  originalRequest: "Private original text", subject: "Epson L3250", facts: { category:"product", model:"Epson L3250" },
  sourceLanguage: "English", responseLanguage: "English", timezone: "Asia/Kolkata", area: "Jalgaon",
  intent: "price", date: null, timeWindow: null, mandatory: [], preferences: [],
  maximumContacts: 2, allowedActions: ["enquiry"], needsDate: false, needsTime: false,
};

function participant(id = "paper", phone = "+12025550101"): Participant {
  return {
    id, name: "Paper Kite", phone, category: "product", area: "Jalgaon", language: "Marathi",
    updatedAt: "2026-12-25T16:00:00Z", verified: true, optedOut: false,
    consent: { purpose: "automated-enquiry", phone, grantedAt: "2026-12-24T12:00:00Z",
      expiresAt: "2026-12-30T12:00:00Z", withdrawn: false, evidenceId: "fictional-evidence" },
  };
}

function ref({task, revision, ticket}: ReviewView): Reference { return { task, revision, ticket }; }

function setup(rows = [participant()]) {
  let now = Date.parse("2026-12-26T12:00:00Z");
  const calls: Parameters<TestProvider["rehearse"]>[0][] = [];
  const provider: TestProvider = { rehearse: input => { calls.push(input); } };
  const access: Access = { owner: "owner", operator: () => ({ id:"operator", expires: now + 60000 }), provider: () => provider };
  const service = new ReviewService(listings("demo", () => []), directory(() => rows), () => now);
  const open = () => service.execute(access, { type: "open", brief })!;
  const select = (view: ReviewView, selected = ["paper"]) =>
    service.execute(access, {type:"select", ...ref(view), selected})!;
  return { access, service, calls, open, select, rows, advance: (ms: number) => { now += ms; } };
}

test("no eligible business, no pilot approval", () => {
  const { open, select, service, access } = setup([{ ...participant(), verified:false }]);
  const view = select(open());
  expect(view.canApprove).toBe(false);
  expect(() => service.execute(access, { type:"approve", ...ref(view) })).toThrow();
  expect(setup([]).open().contacts).toEqual([]);
});

test("validate international format, mask and collapse exact duplicates", () => {
  const view = setup([participant(), participant()]).open();
  expect(view.contacts).toHaveLength(1);
  expect(view.contacts[0].masked).toBe("•••• 0101");
  expect(JSON.stringify(view)).not.toMatch(/1202555|fictional-evidence|Private original/);
  for (const phone of ["02025550101", "+001234567890", "+12025550101123456789", "+1 202 555 0101"]) {
    expect(() => setup([participant("paper",phone)]).open()).toThrow();
  }
});

test("conflicting duplicates including opt-outs in another area fail closed", () => {
  const other = { ...participant("alias"), optedOut:true, area:"Pune" };
  expect(setup([participant(), other]).open().contacts).toEqual([]);
  expect(setup([participant(), participant("paper", "+12025550102")]).open().contacts).toEqual([]);
});

test("a search lead cannot authorize an attempt", () => {
  const { access } = setup();
  const leads = listings("lead", () => [{ id:"paper", name:"Paper", area:"Jalgaon", category:"product",
    language:"English", updatedAt:"2026-12-20T00:00:00Z" }]);
  const s = new ReviewService(leads, leads);
  const opened = s.execute(access, { type:"open", brief })!;
  const v = s.execute(access, {type:"select", ...ref(opened), selected:["paper"]})!;
  expect(v.contacts[0].eligibility).toBe("lead only");
  expect(() => s.approve(access, v)).toThrow();
});

test("one explicit approval, one rehearsal, no retry", () => {
  const { open, select, service, access, calls } = setup();
  const v = select(open());
  expect(v.canApprove).toBe(true);
  expect(() => service.dispatch(access, v)).toThrow();
  service.execute(access, { type:"approve", ...ref(v) });
  expect(calls).toEqual([{ contactId:"paper", limit:1, disclosures:v.disclosures, questions:v.questions }]);
  expect(() => service.execute(access, { type:"approve", ...ref(v) })).toThrow();
  expect(calls).toHaveLength(1);
});

test("expired approval and expired review cannot be replayed", () => {
  const s = setup();
  const v = s.select(s.open());
  s.service.approve(s.access, v);
  s.advance(30_000);
  expect(() => s.service.dispatch(s.access, v)).toThrow();
  s.advance(570_000);
  expect(() => s.service.approve(s.access, v)).toThrow();
  expect(s.calls).toHaveLength(0);
});

test("changed recipients invalidate approval even when restored", () => {
  const s = setup([participant(), participant("ink", "+12025550102")]);
  const v = s.select(s.open());
  s.service.approve(s.access, v);
  const next = s.select(s.select(v, ["ink"]), ["paper"]);
  expect(() => s.service.dispatch(s.access, v)).toThrow();
  expect(() => s.service.dispatch(s.access, next)).toThrow();
  expect(s.calls).toHaveLength(0);
});

for (const change of ["withdrawal","opt out","unverified","phone","operator","provider","record","expired consent"] as const) {
  test("dispatch rechecks " + change, () => {
    const s = setup();
    const v = s.select(s.open());
    s.service.approve(s.access, v);
    const row = s.rows[0];
    switch (change) {
      case "withdrawal": row.consent!.withdrawn = true; break;
      case "opt out": row.optedOut = true; break;
      case "unverified": row.verified = false; break;
      case "phone": row.phone = row.consent!.phone = "+12025550102"; break;
      case "operator": s.access.operator = () => null; break;
      case "provider": s.access.provider = () => null; break;
      case "record": row.name = "Changed"; break;
      case "expired consent": row.consent!.expiresAt = "2026-12-26T11:00:00Z"; break;
    }
    expect(() => s.service.dispatch(s.access, v)).toThrow();
    expect(s.calls).toHaveLength(0);
  });
}

test("reject forged fields, wrong owner, missing review and over-limit recipients", () => {
  const s = setup([participant(), participant("ink", "+12025550102"), participant("desk", "+12025550103")]);
  const v = s.select(s.open());
  for (const extra of [{ phone:"+12025550101" }, { questions:["buy"] }, { limit:4 }, { role:"pilot" },
    { selected:["ink"] }, { ticket:crypto.randomUUID() }, { type:"dispatch" }]) {
    expect(() => s.service.execute(s.access, { type:"approve", ...ref(v), ...extra })).toThrow();
  }
  expect(() => s.service.approve({ ...s.access, owner:"someone else" }, v)).toThrow();
  for (const ids of [["paper","paper"], ["unknown"], ["paper","ink","desk"]]) {
    expect(() => s.select(v, ids)).toThrow();
  }
  expect(s.select(v, ["paper","ink"]).canApprove).toBe(false);
  expect(s.calls).toHaveLength(0);
});

test("new plan and changed area invalidate approval and reset selections", () => {
  const s = setup();
  const v = s.select(s.open());
  s.service.approve(s.access, v);
  const next = s.service.execute(s.access, { type:"area", ...ref(v), area:"Pune" })!;
  expect(next.selected).toEqual([]);
  expect(next.disclosures).toContain("Pune");
  expect(() => s.service.dispatch(s.access, v)).toThrow();
  const replacement = s.select(s.open());
  s.service.approve(s.access, replacement);
  s.service.execute(s.access, { type:"open", brief:{ ...brief, maximumContacts:1 } });
  expect(() => s.service.dispatch(s.access, replacement)).toThrow();
});

test("public API denies forged live approval even with a real review ticket", async ({ request, baseURL }) => {
  const post = (data: unknown) => request.post("/api/review", { headers: { Origin: baseURL! }, data });
  const crossSite = await request.post("/api/review", {
    headers: { Origin:"https://unrelated.invalid" }, data: {type:"open", brief},
  });
  expect(crossSite.status()).toBe(403);
  const opened = await post({ type:"open", brief });
  expect(opened.status()).toBe(200);
  const view = await opened.json();
  expect(view.canApprove).toBe(false);
  expect((await post({ type:"approve", ...ref(view) })).status()).toBe(403);
  expect((await post({ type:"approve", ...ref(view), phone:"+12025550101" })).status()).toBe(400);
  expect((await post({ type:"dispatch", ...ref(view) })).status()).toBe(400);
  expect((await post({ type:"simulate", ...ref(view) })).status()).toBe(200);
});
