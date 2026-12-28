import { briefSchema, commandSchema, conversationSchema, enquirySchema, extractionSchema, prompts,
  spokenReplySchema, type SpokenReply, type Brief, type Enquiry, type Extraction } from "./enquiry.ts";
import { productPhrasing } from "./product-mentions.ts";

export type PlanningContext = {
  spokenLanguage?:string;
  previous?:Pick<Brief,"subject"|"facts"|"intent"|"date"|"timeWindow"|"mandatory"|"preferences"|"clarification"> & {areaKnown:boolean};
};
export interface Planner {
  provider: "fixture" | "sarvam";
  extract(text: string, field?: string, context?:PlanningContext): Promise<unknown> | unknown;
}

function localDate(day: Extraction["day"], timeZone: string, now: Date) {
  if (!day || day === "unclear") return null;
  if (/^\d/.test(day)) return day;
  // Only use UTC arithmetic on the local calendar components, including across DST.
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, month: "numeric", day: "numeric", year: "numeric" }).formatToParts(now);
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
  const date = new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
  const weekday = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"].indexOf(day);
  const offset = day === "today" ? 0 : day === "tomorrow" ? 1 : (weekday - date.getUTCDay() + 7) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0,10);
}

function conflict(lines: string[]) {
  let min = 0, max = Infinity;
  for (const line of lines) {
    const value = Number(line.replaceAll(",","").match(/\d+/)?.[0]);
    if (/^(over|above|at least)/i.test(line)) min = Math.max(min, value + (/^at least/i.test(line) ? 0 : 1));
    if (/^(under|below|at most)/i.test(line)) max = Math.min(max, value - (/^at most/i.test(line) ? 0 : 1));
  }
  return min > max;
}

export function review(brief: Brief, provider: Enquiry["provider"]): Enquiry {
  const b = briefSchema.parse(brief);
  const missingFields: Enquiry["missingFields"] = [];
  if (!b.subject) missingFields.push("subject");
  if (b.facts.category === "product" && !b.facts.model) missingFields.push("model");
  if (conflict(b.mandatory)) missingFields.push("conflict");
  if ((b.needsDate || b.facts.category === "court") && !b.date) missingFields.push("date");
  if ((b.needsTime || b.facts.category === "court") && !b.timeWindow) missingFields.push("time");
  if (!b.area) missingFields.push("area");
  if (b.facts.category === "court" && !b.facts.duration) missingFields.push("duration");
  if (b.clarification) missingFields.push("detail");
  const questions = {
    product: ["Is the exact model in stock?", "What is the total price including GST?"],
    court: ["Is the court free for the requested time?", "What is the full court fee?"],
    housing: ["What does the rent include?", "How much is the deposit?"],
    gym: ["When do you open?", "What does membership cost including fees?"],
    general: [b.intent === "price" ? "What is the total cost?" :
      b.intent === "availability" ? "Is the requested slot or item available?" : "Can you meet these requirements?"],
  }[b.facts.category];
  return enquirySchema.parse({ ...b, provider, missingFields, questions });
}

function mergeFacts(old: Brief["facts"] | undefined, next: Extraction["facts"]) {
  if (!next) return old ?? { category: "general" as const, service: null };
  if (old?.category === next.category && Object.values(next).includes(null)) return old;
  return next;
}

// Permit grammatical links in a name, but never jump over a correction,
// negation, quantity or arbitrary intervening words to construct a match.
function mentioned(text: string, value: string, model = false) {
  const compact = text.replace(/\s+/gu, " ");
  const phrase = value.replace(/\s+/gu, " ");
  const variants = [compact, productPhrasing(compact), compact.replace(/ (?:ka|ki|ke|का|की|के|चा|ची|चे) /giu, " ")];
  return variants.some(source => {
    if (!model) return source.includes(phrase);
    for (let at = source.indexOf(phrase); at >= 0; at = source.indexOf(phrase,at+1)) {
      const before = source[at-1] ?? "";
      const after = source[at+phrase.length] ?? "";
      if (!/[\p{L}\p{M}\d_-]/u.test(before+after)) return true;
    }
    return false;
  });
}

export async function plan(input: unknown, adapter: Planner, now = new Date()): Promise<Enquiry> {
  const result=await resolveTurn(input,adapter,now);
  return enquirySchema.parse(result);
}

export async function resolveTurn(input:unknown, adapter:Planner, now=new Date()):Promise<Enquiry|SpokenReply> {
  const cmd = commandSchema.parse(input);
  if (cmd.type === "edit") return review(cmd.brief, "manual");
  const old = cmd.type === "answer" ? cmd.previous : undefined;
  const field = old?.missingFields[0];
  const context:PlanningContext = {spokenLanguage:cmd.spokenLanguage};
  if (old) {
    const {subject,facts,intent,date,timeWindow,mandatory,preferences,clarification}=old;
    context.previous={subject,facts,intent,date,timeWindow,mandatory,preferences,clarification,areaKnown:!!old.area};
  }
  const result = await adapter.extract(cmd.text,field,context);
  if (cmd.spokenLanguage && adapter.provider==="sarvam" && result && typeof result==="object" && "speech" in result)
    return spokenReplySchema.parse(result);
  const change = adapter.provider==="fixture" ?
    {...extractionSchema.parse(result),clarification:null,removeMandatory:[],removePreferences:[]} :
    conversationSchema.parse(result);
  if (change.subject && change.subject!==old?.subject && !mentioned(cmd.text,change.subject))
    throw new Error("Missing subject evidence");
  for (const [key,value] of Object.entries(change.facts ?? {})) {
    if (key === "category" || !value) continue;
    if (old && old.facts.category===change.facts?.category &&
        Object.entries(old.facts).some(([name,entry])=>name===key && entry===value)) continue;
    const supported = key === "model" || key === "service"
      ? mentioned(cmd.text,value,key === "model") : cmd.text.includes(value);
    if (!supported) throw new Error("Missing fact evidence");
  }
  if (change.area && change.area!==old?.area && !cmd.text.includes(change.area))
    throw new Error("Missing area evidence");
  for (const key of ["mandatory","preferences"] as const)
    if (change[key].some(span=>!cmd.text.includes(span) && !old?.[key].includes(span)))
      throw new Error("Missing evidence");
  const timezone = cmd.type === "start" ? cmd.timezone : cmd.previous.timezone;
  const replacePrice = adapter.provider==="fixture" && (field === "conflict" || /actually|instead|change/i.test(cmd.text))
    && change.mandatory.some(s => /^(under|over|above|below|at most|at least)/i.test(s));
  if (change.removeMandatory.some(s=>!old?.mandatory.includes(s)) ||
      change.removePreferences.some(s=>!old?.preferences.includes(s))) throw new Error("Unknown correction");
  const kept = (old?.mandatory ?? []).filter(s => !change.removeMandatory.includes(s) &&
    (!replacePrice || !/^(under|over|above|below|at most|at least)/i.test(s)));
  const preferred = (old?.preferences ?? []).filter(s=>!change.removePreferences.includes(s));
  const updated = review({
    originalRequest: old?.originalRequest ?? cmd.text, sourceLanguage: old?.sourceLanguage ?? change.sourceLanguage,
    businessLanguage: cmd.type === "start" ? cmd.businessLanguage : cmd.previous.businessLanguage,
    responseLanguage: change.responseLanguage ?? (cmd.type === "start" ? cmd.responseLanguage : cmd.previous.responseLanguage),
    timezone, intent: change.intent ?? old?.intent ?? "details",
    area: change.area ?? old?.area ?? null, subject: change.subject ?? old?.subject ?? null,
    facts: mergeFacts(old?.facts, change.facts),
    date: change.day ? localDate(change.day, timezone, now) : old?.date ?? null,
    timeWindow: change.time === "unclear" ? null : change.time ?? old?.timeWindow ?? null,
    needsTime: !!(change.slot || change.time || old?.needsTime),
    needsDate: !!(change.slot || change.day || old?.needsDate),
    mandatory: [...new Set([...kept, ...change.mandatory])],
    preferences: [...new Set([...preferred, ...change.preferences])],
    maximumContacts: change.maximumContacts ?? old?.maximumContacts ?? 3, allowedActions: ["enquiry"],
  }, adapter.provider);
  // Ask required questions first. The next turn can reassess any additional
  // ambiguity after that answer, without speaking two questions at once.
  if (updated.missingFields.length || !change.clarification) return updated;
  return enquirySchema.parse({...updated,clarification:change.clarification,missingFields:["detail"]});
}

export function nextQuestion(plan: Enquiry) {
  return plan.clarification ?? prompts[plan.missingFields[0]];
}
