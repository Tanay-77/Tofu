import type { Pilot, DispatchState } from "./voice-call";
import type { Brief } from "./enquiry.ts";
import { subjectOf, timingOf } from "./voice-turn.ts";
import { review } from "./planning.ts";
import { eligible, type Candidate, type Discovery } from "./discovery.ts";
import { reviewCommand, reviewView, type Reference, type ReviewView } from "./review-contract.ts";

export type Operator = { id: string; expires: number };
export interface TestProvider {
  // Only a no-dial rehearsal is supported. The provider never receives a phone number.
  rehearse(input: { contactId: string; questions: string[]; disclosures: string[]; limit: 1 }): void;
}
export type Access = {
  owner: string;
  operator: () => Operator | null;
  provider: () => TestProvider | null;
  pilot?: Pilot;
};
type Task = Reference & {
  owner: string; operatorId: string | null; expires: number;
  brief: Brief; questions: string[]; disclosures: string[];
  candidates: Candidate[]; selected: string[];
  bolna: boolean; executionId: string | null;
  live: boolean; dispatchState: DispatchState | null;
  result: ReviewView["result"]; rehearsed: boolean;
};
type Approval = {
  snapshot: string; expires: number; provider: TestProvider;
};

function deny(): never { throw new Error("Review unavailable"); }

function describe(b: Brief, bolna: boolean) {
  const w = b.timeWindow;
  const details = [b.subject, b.area, b.businessLanguage && "Conversation in " + b.businessLanguage, ...Object.entries(b.facts)
    .filter(([key]) => key !== "category").map(([, value]) => value),
    b.date, w && [w.relation, w.from, w.until, b.timezone].filter(Boolean).join(" "),
    ...b.mandatory.map(s => "Required · " + s), ...b.preferences.map(s => "Preferred · " + s)];
  if (bolna) {
    details.push("Request language · " + b.sourceLanguage, "Goal · " + b.intent);
    if (b.mandatory.length) details.push("Check each required condition separately. Clarify any exceptions.");
    if (b.intent === "price") details.push("If the total is unclear, ask which taxes and fees are extra.");
    if (b.date || w) details.push("Confirm the exact local date and time before reporting availability.");
    details.push("Ask one question at a time. Leave missing answers unknown. No commitments. Stop on refusal.");
  }
  return [...new Set(details.filter((v): v is string => !!v))];
}

function localQuestions(b:Brief, language:"hi-IN"|"mr-IN") {
  const hi = language==="hi-IN";
  const item = subjectOf(b);
  const when = timingOf(b,language);
  const place = b.area + (hi ? " में" : " मध्ये");
  const request = [place,when,item].filter(Boolean).join(" ");
  const lines = hi ? [
    "नमस्ते, मैं टोफू हूँ, एक एआई सहायक। क्या मैं एक जानकारी के लिए आपसे बात कर सकता हूँ?",
    "आप किस भाषा में बात करना चाहेंगे?", "क्या "+request+" उपलब्ध है?",
  ] : [
    "नमस्कार, मी टोफू, एक एआय सहाय्यक आहे. एका चौकशीसाठी बोलू शकतो का?",
    "तुम्हाला कोणत्या भाषेत बोलायला आवडेल?", request+" उपलब्ध आहे का?",
  ];
  if (b.businessQuestions) return [...lines.slice(0,2), ...b.businessQuestions];
  const category = b.facts.category;
  if (category==="court" && !b.needsTime)
    lines.push(hi ? "कोर्ट कितने बजे खुलता और बंद होता है?" : "कोर्ट उघडण्याची आणि बंद होण्याची वेळ काय आहे?");
  if (b.intent==="price" || category==="product" || category==="court")
    lines.push(hi ? item+" की सभी टैक्स और शुल्क मिलाकर कुल कीमत कितनी है?" : item+" साठी कर आणि शुल्क धरून एकूण किती पैसे होतील?");
  if (category==="gym") {
    lines.push(hi ? "जिम कितने बजे खुलता है?" : "जिम किती वाजता उघडते?");
    if (b.intent!=="price") lines.push(hi ? "सभी शुल्क मिलाकर सदस्यता कितने की है?" : "सगळे शुल्क धरून सदस्यत्व कितीला मिळेल?");
  }
  if (category==="housing") lines.push(...(hi ? ["किराए में क्या शामिल है?", "डिपॉज़िट कितना है?"] :
    ["भाड्यात काय समाविष्ट आहे?", "डिपॉझिट किती आहे?"]));
  if (category==="general" && b.intent==="details")
    lines.push(hi ? item+" में क्या शामिल है?" : item+" मध्ये काय समाविष्ट आहे?");
  for (const condition of b.mandatory)
    lines.push((hi ? "क्या यह शर्त पूरी हो सकती है — " : "ही अट पूर्ण होईल का — ")+condition+"?");
  for (const preference of b.preferences)
    lines.push((hi ? "क्या यह विकल्प मिल सकता है — " : "हा पर्याय मिळेल का — ")+preference+"?");
  return [...new Set(lines)];
}

function questions(b: Brief, bolna: boolean, defaults: string[]) {
  const intro = ["I’m Tofu, an AI assistant. May I ask about an enquiry?", "Which language do you prefer?"];
  if (!bolna && !b.businessQuestions) return [...intro, ...defaults];
  if (b.businessLanguage==="हिन्दी") return localQuestions(b,"hi-IN");
  if (b.businessLanguage==="मराठी") return localQuestions(b,"mr-IN");
  if (b.businessQuestions) return [...intro, ...b.businessQuestions];
  const w = b.timeWindow;
  const time = w && [w.relation, w.from, w.relation === "between" && "and", w.until, b.timezone].filter(Boolean).join(" ");
  const detail = Object.entries(b.facts).find(([key]) => key !== "category")?.[1];
  const subject = [b.subject, detail && !b.subject?.includes(detail) && "(" + detail + ")"].filter(Boolean).join(" ");
  const request = [subject, "in " + b.area, b.date && "on " + b.date, time].filter(Boolean).join(" ");
  const prompts = ["Is " + request + " available?"];
  if (b.facts.category==="court" && !b.needsTime) prompts.push("What are the court's opening hours?");
  if (b.intent === "price" || b.facts.category === "product" || b.facts.category === "court")
    prompts.push("What is the total price for " + subject + " including taxes and fees?");
  if (b.facts.category === "gym" || b.facts.category === "housing") prompts.push(...defaults);
  if (b.intent === "details" && b.facts.category === "general") prompts.push("What does " + subject + " include?");
  return [...new Set([...intro, ...prompts,
    ...b.mandatory.map(value => "Can you meet this requirement — " + value + "?"),
    ...b.preferences.map(value => "Is this option possible — " + value + "?")])];
}

function snapshot(task: Task) {
  // Includes the reviewed destination and consent version. Never serialize this to clients.
  return JSON.stringify(task);
}

export class ReviewService {
  private tasks = new Map<string, Task>();
  private approvals = new Map<string, Approval>();

  private demo: Discovery;
  private privateDirectory: Discovery;
  private now: () => number;

  constructor(demo: Discovery, privateDirectory: Discovery, now: () => number = Date.now) {
    this.demo = demo;
    this.privateDirectory = privateDirectory;
    this.now = now;
  }

  // Only a server-owned snapshot may be resumed. Rebuild the candidate and questions
  // from current evidence so a stale review cannot authorize a changed call.
  resume(access: Access, brief: Brief, saved: ReviewView) {
    const fresh = this.execute(access, {type:"open",brief});
    const t = this.tasks.get(access.owner);
    if (!t || !fresh || !fresh.live || !fresh.bolna || !saved.live || !saved.bolna ||
        saved.result || saved.dispatchState || saved.rehearsed || saved.limit !== 1 ||
        saved.selected.length > 1 || saved.selected.some(id => !fresh.contacts.some(c => c.id === id)) ||
        JSON.stringify(saved.contacts) !== JSON.stringify(fresh.contacts) ||
        JSON.stringify(saved.questions) !== JSON.stringify(fresh.questions) ||
        JSON.stringify(saved.disclosures) !== JSON.stringify(fresh.disclosures) ||
        saved.area !== fresh.area || Date.parse(saved.expiresAt) <= this.now()) deny();
    Object.assign(t, { task:saved.task, ticket:saved.ticket, revision:saved.revision,
      expires:Date.parse(saved.expiresAt), selected:saved.selected });
  }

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
    return !!t.operatorId && t.operatorId === this.operator(access) && !t.dispatchState &&
      (t.live ? !!access.pilot && t.bolna === (access.pilot.kind === "bolna") : !!access.provider()) &&
      !t.result && !t.rehearsed && t.selected.length === 1 && t.brief.maximumContacts >= 1 &&
      selected?.card.source === "directory" && selected.card.eligibility === "eligible" &&
      !!selected.record && selected.record.id === selected.card.id && eligible(selected.record, this.now());
  }

  private view(t: Task, access: Access): ReviewView {
    const participant = t.candidates.find(c => c.card.id === t.selected[0])?.record;
    const enabled = !t.live || !!(participant && access.pilot?.available(participant.id, participant.phone));
    return reviewView.parse({
      bolna: t.bolna, executionId: t.executionId,
      live: t.live, dispatchState: t.dispatchState,
      task: t.task, revision: t.revision, ticket: t.ticket, expiresAt: new Date(t.expires).toISOString(),
      area: t.brief.area, limit: t.bolna ? 1 : t.brief.maximumContacts, questions: t.questions, disclosures: t.disclosures,
      contacts: t.candidates.map(c => c.card), selected: t.selected, canApprove: enabled && this.allowed(t, access),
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
    if (t.live || !provider || this.approvals.has(access.owner)) deny();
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

  async approveLive(access: Access, raw: unknown): Promise<ReviewView> {
    const cmd = reviewCommand.parse(raw);
    if (cmd.type !== "approve-live") deny();
    const t = this.current(access, cmd);
    const pilot = access.pilot;
    if (!pilot || !t.live || !t.operatorId) deny();
    this.recheck(t, access);
    const participant = t.candidates.find(c => c.card.id === t.selected[0])?.record;
    if (!participant || !pilot.available(participant.id, participant.phone)) deny();
    const expires = Math.min(t.expires, this.now() + 30000);
    const approved = snapshot(t);
    const recheck = () => {
      if (this.current(access, cmd) !== t || expires <= this.now() ||
          snapshot(t) !== approved || access.pilot !== pilot) deny();
      this.recheck(t, access);
    };
    const pending = pilot.dispatch({
      context: t.bolna ? {
        business: [participant.name, participant.category, participant.area, participant.language].join(" · "),
        requirements: t.disclosures.join("\n"),
      } : undefined,
      task: t.task, revision: t.revision, owner: t.owner, operator: t.operatorId, expires,
      contactId: participant.id, destination: participant.phone, limit: 1,
      questions: [...t.questions], disclosures: [...t.disclosures],
    }, recheck);
    // The synchronous claim and final check precede the first network await.
    t.ticket = crypto.randomUUID();
    t.dispatchState = "reconcile";
    const receipt = await pending;
    if (typeof receipt === "string") t.dispatchState = receipt;
    else {
      t.dispatchState = "submitted";
      t.executionId = receipt.executionId;
    }
    if (this.tasks.get(access.owner) !== t || this.operator(access) !== t.operatorId) deny();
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
      const bolna = !!operatorId && access.pilot?.kind === "bolna";
      const task: Task = {
        bolna, executionId: null,
        task: crypto.randomUUID(), revision: 1, ticket: crypto.randomUUID(),
        live: !!operatorId && !!access.pilot, dispatchState: null,
        owner: access.owner, operatorId, expires: this.now() + 600_000,
        brief: cmd.brief, candidates, disclosures: describe(cmd.brief, bolna),
        questions: questions(cmd.brief, bolna, plan.questions),
        selected: bolna && candidates.length === 1 && candidates[0].card.eligibility === "eligible"
          ? [candidates[0].card.id] : operatorId ? [] : candidates.slice(0, plan.maximumContacts).map(c => c.card.id),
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
    if (t.rehearsed || t.result || t.dispatchState || cmd.type === "approve-live") deny();
    if (cmd.type === "approve") {
      this.approve(access, cmd);
      return this.dispatch(access, cmd);
    }
    this.approvals.delete(access.owner);
    if (cmd.type === "area") {
      const next = { ...t.brief, area: cmd.area };
      const candidates = this.search(next, !!t.operatorId);
      t.brief = next;
      t.disclosures = describe(next, t.bolna);
      t.questions = questions(next, t.bolna, review(next,"manual").questions);
      t.candidates = candidates;
      t.selected = [];
    } else if (cmd.type === "select") {
      if (cmd.selected.length > (t.bolna ? 1 : t.brief.maximumContacts) ||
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
