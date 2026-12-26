export type TaskStatus = "draft" | "clarification" | "plan-review" | "running"
  | "partial" | "completed" | "failed" | "cancelled";

export type Requirement = {
  id: string;
  label: string;
  value: string;
  options: readonly string[];
};

export type Business = { id: string; name: string; specialty: string };
export type Approval = {
  id: string;
  taskId: string;
  revision: number;
  businessIds: string[];
  approvedAt: string;
  mode: "demo" | "live";
};

export type Attempt = {
  id: string;
  businessId: string;
  approvalId: string;
  status: "queued" | "calling" | "answered" | "unanswered" | "failed" | "cancelled";
};

export type Offer = {
  id: string;
  attemptId: string;
  businessId: string;
  source: "simulated" | "live";
  receivedAt: string;
  reply: string;
  totalPaise: number | null;
  facts: Record<string, string | null>;
};

export type Plan = {
  request: string;
  language: string;
  requirements: Requirement[];
  businesses: Business[];
  questions: string[];
};

export type Task = Plan & {
  id: string;
  mode: Approval["mode"];
  status: TaskStatus;
  revision: number;
  selected: string[];
  approval: Approval | null;
  attempts: Attempt[];
  offers: Offer[];
};

export const draft: Task = {
  id: "", mode: "demo", revision: 0, status: "draft", request: "", language: "",
  requirements: [], businesses: [], questions: [], selected: [],
  approval: null, attempts: [], offers: [],
};

export type Outcome = { status: "unanswered" | "failed" } |
  { status: "answered"; answer: Pick<Offer, "reply" | "totalPaise" | "facts"> };

export type Action =
  | { type: "submit"; id: string; plan: Plan }
  | { type: "change"; id: string; value: string }
  | { type: "review"; questions: string[] }
  | { type: "edit" }
  | { type: "toggle"; id: string }
  | { type: "approve"; taskId: string; revision: number; at: string }
  | { type: "start"; attemptId: string }
  | { type: "resolve"; attemptId: string; outcome: Outcome; at: string }
  | { type: "cancel" }
  | { type: "reset" };

export const isPending = (a: Attempt) => a.status === "queued" || a.status === "calling";
export const isComplete = (offer: Offer) =>
  offer.totalPaise !== null && Object.values(offer.facts).every(value => value !== null);
export const ready = (task: Task) => task.requirements.length > 0 &&
  task.requirements.every(r => r.value && r.options.includes(r.value));

function finish(attempts: Attempt[], offers: Offer[]): TaskStatus {
  if (attempts.some(isPending)) return "running";
  if (!offers.length) return "failed";
  return offers.length === attempts.length && offers.every(isComplete) ? "completed" : "partial";
}

// Invalid commands and duplicate or late notifications are identity transitions.
export function transition(task: Task, action: Action): Task {
  const { status, revision, attempts } = task;
  switch (action.type) {
    case "reset": return draft;
    case "submit": {
      const { businesses, request } = action.plan;
      const ids = businesses.map(b => b.id);
      if (status !== "draft" || !action.id || !request.trim() || !ids.length ||
          new Set(ids).size !== ids.length) return task;
      return { ...draft, ...action.plan, id: action.id, selected: ids, status: "clarification" };
    }
    case "edit":
      if (!["plan-review", "partial", "completed", "failed", "cancelled"].includes(status)) return task;
      return { ...task, status: "clarification", revision: revision + 1,
        approval: null, attempts: [], offers: [], questions: [] };
    case "change": {
      const field = task.requirements.find(r => r.id === action.id);
      if (status !== "clarification" || !field || !field.options.includes(action.value)) return task;
      return { ...task, revision: revision + 1, requirements: task.requirements.map(
        r => r === field ? { ...r, value: action.value } : r) };
    }
    case "review":
      if (status !== "clarification" || !ready(task) || !action.questions.length) return task;
      return { ...task, questions: action.questions, status: "plan-review" };
    case "toggle":
      if (status !== "plan-review" || !task.businesses.some(b => b.id === action.id)) return task;
      return { ...task, revision: revision + 1, selected: task.selected.includes(action.id)
        ? task.selected.filter(id => id !== action.id) : [...task.selected, action.id] };
    case "approve": {
      if (status !== "plan-review" || !task.selected.length || action.taskId !== task.id ||
          action.revision !== revision || task.mode !== "demo") return task;
      const approval: Approval = {
        id: task.id + "/" + revision, taskId: task.id, mode: task.mode, revision,
        businessIds: [...task.selected], approvedAt: action.at,
      };
      return { ...task, approval, status: "running", attempts: approval.businessIds.map(
        businessId => ({ id: approval.id + "/" + businessId, businessId,
          approvalId: approval.id, status: "queued" })) };
    }
    case "cancel":
      if (status !== "running") return task;
      return { ...task, status: "cancelled", attempts: attempts.map(
        a => isPending(a) ? { ...a, status: "cancelled" } : a) };
    case "start":
    case "resolve": {
      const attempt = attempts.find(a => a.id === action.attemptId);
      if (status !== "running" || !attempt || attempt.approvalId !== task.approval?.id) return task;
      if (action.type === "start") {
        if (attempt.status !== "queued") return task;
        return { ...task, attempts: attempts.map(a => a === attempt ? { ...a, status: "calling" } : a) };
      }
      if (attempt.status !== "calling") return task;
      const { outcome } = action;
      const updated = attempts.map(a => a === attempt ? { ...a, status: outcome.status } : a);
      const offers: Offer[] = outcome.status === "answered" ? [...task.offers, {
        ...outcome.answer, id: attempt.id + "/offer", businessId: attempt.businessId,
        attemptId: attempt.id, receivedAt: action.at, source: task.mode === "demo" ? "simulated" : "live",
      }] : task.offers;
      return { ...task, attempts: updated, offers, status: finish(updated, offers) };
    }
  }
}
