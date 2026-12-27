import type { Brief } from "./enquiry";
import { review } from "./planning";
import { eligible, type Candidate, type Discovery } from "./discovery";
import { reviewCommand, reviewView, type Reference, type ReviewView } from "./review-contract";

export type Operator = { id: string; expires: number };
export interface TestProvider {
  // Only a no-dial rehearsal is supported. The provider never receives a phone number.
  rehearse(input: { contactId: string; questions: string[]; disclosures: string[]; limit: 1 }): void;
}
export type Access = {
  owner: string;
  operator: () => Operator | null;
  provider: () => TestProvider | null;
};
type Task = Reference & {
  owner: string; operatorId: string | null; expires: number;
  brief: Brief; questions: string[]; disclosures: string[];
  candidates: Candidate[]; selected: string[];
  result: ReviewView["result"]; rehearsed: boolean;
};
type Approval = {
  snapshot: string; expires: number; provider: TestProvider;
};

function deny(): never { throw new Error("Review unavailable"); }

function describe(b: Brief) {
  const w = b.timeWindow;
  const details = [b.subject, b.area, b.businessLanguage && "Conversation in " + b.businessLanguage, ...Object.entries(b.facts)
    .filter(([key]) => key !== "category").map(([, value]) => value),
    b.date, w && [w.relation, w.from, w.until, b.timezone].filter(Boolean).join(" "),
    ...b.mandatory.map(s => "Required · " + s), ...b.preferences.map(s => "Preferred · " + s)];
  return [...new Set(details.filter((v): v is string => !!v))];
}

function snapshot(task: Task) {
  // Includes the reviewed destination and consent version. Never serialize this to clients.
  return JSON.stringify(task);
}

export class ReviewService {
  private tasks = new Map<string, Task>();
  private approvals = new Map<string, Approval>();

  constructor(private demo: Discovery, private privateDirectory: Discovery,
    private now: () => number = Date.now) {}

  private operator(access: Access) {
    const operator = access.operator();
    return operator?.id && operator.expires > this.now() ? operator.id : null;
  }

  private current(access: Access, ref: Reference) {
    const t = this.tasks.get(access.owner);
    if (!t || t.owner !== access.owner || t.task !== ref.task || t.ticket !== ref.ticket ||
        t.revision !== ref.revision || t.expires <= this.now() ||
        t.operatorId !== this.operator(access)) deny();
    return t;
  }

  private search(brief: Brief, pilot: boolean) {
    if (!brief.area) deny();
    const adapter = pilot ? this.privateDirectory : this.demo;
    return structuredClone(adapter.find({ category: brief.facts.category, area: brief.area }, this.now()));
  }

  private allowed(t: Task, access: Access) {
    const selected = t.candidates.find(c => c.card.id === t.selected[0]);
    return !!t.operatorId && t.operatorId === this.operator(access) && !!access.provider() &&
      !t.result && !t.rehearsed && t.selected.length === 1 && t.brief.maximumContacts >= 1 &&
      selected?.card.source === "directory" && selected.card.eligibility === "eligible" &&
      !!selected.record && selected.record.id === selected.card.id && eligible(selected.record, this.now());
  }

  private view(t: Task, access: Access): ReviewView {
    return reviewView.parse({
      task: t.task, revision: t.revision, ticket: t.ticket, expiresAt: new Date(t.expires).toISOString(),
      area: t.brief.area, limit: t.brief.maximumContacts, questions: t.questions, disclosures: t.disclosures,
      contacts: t.candidates.map(c => c.card), selected: t.selected, canApprove: this.allowed(t, access),
      result: t.result, rehearsed: t.rehearsed,
    });
  }

  private invalidate(owner: string) {
    this.approvals.delete(owner);
    this.tasks.delete(owner);
  }

  private recheck(t: Task, access: Access) {
    if (!this.allowed(t, access)) deny();
    const latest = this.search(t.brief, true).filter(c => c.card.id === t.selected[0]);
    const original = t.candidates.find(c => c.card.id === t.selected[0]);
    if (latest.length !== 1 || JSON.stringify(latest[0]) !== JSON.stringify(original) ||
        !latest[0].record || !eligible(latest[0].record, this.now())) deny();
  }

  // Approval and dispatch are separate for revalidation. No public dispatch command exists.
  approve(access: Access, ref: Reference) {
    const t = this.current(access, ref);
    this.recheck(t, access);
    const provider = access.provider();
    if (!provider || this.approvals.has(access.owner)) deny();
    this.approvals.set(access.owner, {
      snapshot: snapshot(t), provider, expires: Math.min(t.expires, this.now() + 30_000),
    });
  }

  dispatch(access: Access, ref: Reference) {
    const t = this.current(access, ref);
    const approval = this.approvals.get(access.owner);
    if (!approval) deny();
    this.approvals.delete(access.owner);
    try {
      if (approval.snapshot !== snapshot(t)) deny();
      this.recheck(t, access);
      if (approval.provider !== access.provider() || this.current(access, ref) !== t ||
          approval.expires <= this.now()) deny();
    } catch {
      this.invalidate(access.owner);
      deny();
    }
    // Synchronous, single-process claim before handing off. Failed attempts cannot be replayed.
    t.rehearsed = true;
    t.ticket = crypto.randomUUID();
    approval.provider.rehearse({ contactId: t.selected[0], questions: [...t.questions],
      disclosures: [...t.disclosures], limit: 1 });
    return this.view(t, access);
  }

  execute(access: Access, raw: unknown): ReviewView | null {
    const cmd = reviewCommand.parse(raw);
    if (!access.owner) deny();
    for (const [owner, task] of this.tasks) {
      if (task.expires <= this.now()) this.invalidate(owner);
    }
    if (cmd.type === "open") {
      this.invalidate(access.owner);
      const plan = review(cmd.brief, "manual");
      if (plan.missingFields.length || this.tasks.size >= 1000) deny();
      const operatorId = this.operator(access);
      const candidates = this.search(cmd.brief, !!operatorId);
      const task: Task = {
        task: crypto.randomUUID(), revision: 1, ticket: crypto.randomUUID(),
        owner: access.owner, operatorId, expires: this.now() + 600_000,
        brief: cmd.brief, candidates, disclosures: describe(cmd.brief),
        questions: ["I’m Tofu, an AI assistant. May I ask about an enquiry?",
          "Which language do you prefer?", ...plan.questions],
        selected: operatorId ? [] : candidates.slice(0, plan.maximumContacts).map(c => c.card.id),
        result: null, rehearsed: false,
      };
      this.tasks.set(access.owner, task);
      return this.view(task, access);
    }

    const t = this.current(access, cmd);
    if (cmd.type === "close") {
      this.invalidate(access.owner);
      return null;
    }
    if (t.rehearsed || t.result) deny();
    if (cmd.type === "approve") {
      this.approve(access, cmd);
      return this.dispatch(access, cmd);
    }
    this.approvals.delete(access.owner);
    if (cmd.type === "area") {
      const next = { ...t.brief, area: cmd.area };
      const candidates = this.search(next, !!t.operatorId);
      t.brief = next;
      t.disclosures = describe(next);
      t.candidates = candidates;
      t.selected = [];
    } else if (cmd.type === "select") {
      if (cmd.selected.length > t.brief.maximumContacts ||
          cmd.selected.some(id => !t.candidates.some(c => c.card.id === id))) deny();
      t.selected = cmd.selected;
    } else {
      if (!t.selected.length) deny();
      t.result = t.candidates.filter(c => t.selected.includes(c.card.id)).map(({ card }, i) => ({
        name: card.name, reply: i % 3 === 2 ? "No answer." : i % 3 === 1 ?
          "We need to check the details first." : "We can help. Please confirm the details before visiting.",
      }));
    }
    t.revision++;
    t.ticket = crypto.randomUUID();
    return this.view(t, access);
  }
}
