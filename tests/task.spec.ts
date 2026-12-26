import { expect, test } from "@playwright/test";
import { draft, transition, type Task, type Action } from "../src/domain/task";
import { choice, createPlan, matchScenario, scenarios } from "../src/demo/scenarios";

const at = "2026-12-25T12:00:00Z";
const sample = scenarios[0];
const submit = (id: string): Action => ({
  type: "submit", id, plan: createPlan(sample, sample.request, "English"),
});
const approve = (task: Task): Action => ({
  type: "approve", taskId: task.id, revision: task.revision, at,
});

function review(id: string, scenario = sample) {
  const start = transition(draft, {
    type: "submit", id, plan: createPlan(scenario, scenario.request, "English"),
  });
  const field = scenario.fields.find(f => !f.value)!;
  const clarified = transition(start, { type: "change", id: field.id, value: field.options[0] });
  return transition(clarified, { type: "review", questions: scenario.questions(choice(clarified.requirements)) });
}

function run(id: string) {
  const plan = review(id);
  return transition(plan, approve(plan));
}

function resolve(task: Task, index: number, scenario = sample): Action {
  return { type: "resolve", at, attemptId: task.attempts[index].id,
    outcome: scenario.recipients[index].respond(choice(task.requirements)) };
}

test("duplicate submit, invalid transitions and stale approval are rejected", () => {
  const submitted = transition(draft, submit("a"));
  expect(transition(submitted, submit("b"))).toBe(submitted);
  expect(transition(submitted, approve(submitted))).toBe(submitted);
  expect(transition(submitted, { type: "review", questions: ["?"] })).toBe(submitted);
  const plan = review("a");
  const empty = plan.selected.reduce((t, id) => transition(t, { type: "toggle", id }), plan);
  expect(transition(empty, approve(empty))).toBe(empty);
  const running = transition(plan, approve(plan));
  expect(transition(running, approve(plan))).toBe(running);
  expect(transition(running, resolve(running, 0))).toBe(running);
  expect(transition(running, { type: "edit" })).toBe(running);
  const edit = transition(transition(running, { type: "cancel" }), { type: "edit" });
  expect(edit.approval).toBeNull();
  const revised = transition(edit, { type: "review", questions: plan.questions });
  expect(transition(revised, approve(plan))).toBe(revised);
});

test("cancel retains answers and rejects stale timers after restart", () => {
  let task = run("old");
  task = transition(task, { type: "start", attemptId: task.attempts[0].id });
  task = transition(task, resolve(task, 0));
  task = transition(task, { type: "start", attemptId: task.attempts[1].id });
  const stale = resolve(task, 1);
  const cancelled = transition(task, { type: "cancel" });
  expect(cancelled.attempts.map(a => a.status)).toEqual(["answered", "cancelled", "cancelled"]);
  expect(cancelled.offers).toHaveLength(1);
  expect(transition(cancelled, stale)).toBe(cancelled);
  const reset = transition(cancelled, { type: "reset" });
  expect(reset).toBe(draft);
  const next = run("new");
  const restarted = transition(next, { type: "start", attemptId: next.attempts[1].id });
  expect(transition(restarted, stale)).toBe(restarted);
  expect(transition(restarted, { type: "start", attemptId: task.attempts[2].id })).toBe(restarted);
});

for (const scenario of scenarios) {
  test(scenario.id + " preserves missing answers on partial completion", () => {
    expect(matchScenario(scenario.request)).toBe(scenario);
    const plan = review("example", scenario);
    let task = transition(plan, approve(plan));
    for (const [index, attempt] of task.attempts.entries()) {
      expect(task.status).toBe("running");
      task = transition(task, { type: "start", attemptId: attempt.id });
      const event = resolve(task, index, scenario);
      task = transition(task, event);
      expect(transition(task, event)).toBe(task);
    }
    expect(task.status).toBe("partial");
    expect(task.offers.map(o => o.source)).toEqual(["simulated", "simulated"]);
    expect(task.attempts[2].status).toBe("unanswered");
  });
}

test("a single selected recipient determines completed, partial or failed", () => {
  for (const [index, status] of ["completed", "partial", "failed"].entries()) {
    let plan = review("one");
    for (const [i, id] of plan.selected.entries()) {
      if (i !== index) plan = transition(plan, { type: "toggle", id });
    }
    const running = transition(plan, approve(plan));
    expect(running.attempts).toHaveLength(1);
    const attemptId = running.attempts[0].id;
    const started = transition(running, { type: "start", attemptId });
    expect(transition(started, { type: "resolve", attemptId, at,
      outcome: sample.recipients[index].respond("Today") }).status).toBe(status);
  }
});

test("unsupported requests never silently use unrelated sample data", () => {
  for (const text of ["Buy a camera", "Repair an Epson printer", "Epson L3210", "gym in Delhi",
    "badminton court tomorrow at 4 PM", "printer ink", "print my gym receipt"]) {
    expect(matchScenario(text)).toBeUndefined();
  }
});
