import { groundedConstraint, groundedQuestion } from "./budget.ts";
import { groundedArea } from "./area.ts";
import { briefSchema, commandSchema, conversationSchema, enquirySchema, extractionSchema, prompts,
  readbackFactsSchema, collectionSchema, type FollowUp, type VoiceHistory, spokenReplySchema, type SpokenReply, type Brief, type Enquiry, type Extraction } from "./enquiry.ts";
import { productPhrasing } from "./product-mentions.ts";
import { phraseKey, voiceReply } from "./voice-turn.ts";
import { alreadyAnswered, livePrompt, replyLanguage } from "./live-languages.ts";

export type PlanningContext = {
  spokenLanguage?:string;
  businessLanguage?:Brief["businessLanguage"];
  history?:VoiceHistory;
  readback?:boolean;
  previous?:Pick<Brief,"subject"|"facts"|"intent"|"date"|"timeWindow"|"mandatory"|"preferences"|"clarification"> & {areaKnown:boolean};
};
export interface Planner {
  provider: "fixture" | "sarvam";
  extract(text: string, field?: string, context?:PlanningContext, deadline?:AbortSignal): Promise<unknown> | unknown;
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
  if (b.businessQuestions) {
    const constraints=[...b.mandatory,...b.preferences];
    b.businessQuestions=b.businessQuestions.map(q=>groundedQuestion(q,constraints));
  }
  const missingFields: Enquiry["missingFields"] = [];
  if (!b.subject) missingFields.push("subject");
  if (!b.businessQuestions && b.facts.category === "product" && !b.facts.model) missingFields.push("model");
  if (conflict(b.mandatory)) missingFields.push("conflict");
  if (b.needsDate && !b.date) missingFields.push("date");
  if (b.needsTime && !b.timeWindow) missingFields.push("time");
  if (!b.area) missingFields.push("area");
  if (!b.businessQuestions && b.facts.category === "court" && b.needsTime && !b.facts.duration) missingFields.push("duration");
  if (b.clarification) missingFields.push("detail");
  const questions = b.businessQuestions ?? {
    product: ["Is the exact model in stock?", "What is the total price including GST?"],
    court: [b.needsTime ? "Is the court free for the requested time?" : "What are the court's opening hours?", "What is the full court fee?"],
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

// A user can give the brand with the item, then answer with a model code.
// Match both spans exactly in order, without trusting the assistant's text.
function productAcrossTurns(evidence:string[],subject:string|null,model:string) {
  const parts=model.match(/^(.+) (\S*\d\S*)$/u);
  if (!subject || !parts) return false;
  const [,brand,code]=parts;
  return evidence.some((text,i)=>mentioned(text,brand+" "+subject,true) &&
    evidence.slice(i+1).some(answer=>mentioned(answer,code,true)));
}

export async function plan(input: unknown, adapter: Planner, now = new Date()): Promise<Enquiry> {
  const result=await resolveTurn(input,adapter,now);
  return enquirySchema.parse(result);
}

// A validated extraction can still omit a direct answer. Only use a short literal
// fragment in response to the specific question the app actually asked.
function directAnswer(text:string,field:string|undefined,change:Extraction) {
  if (!field || change.day || change.time || change.slot || change.mandatory.length ||
      change.preferences.length || change.responseLanguage || change.maximumContacts || change.intent) return;
  const value=text.trim().replace(/[.!।]+$/u,"").trim()
    .replace(/^(?:in|near|actually|city is|it's|it is|i (?:already )?said|i (?:already )?told you|maine|मैंने)[, ]+/iu,"")
    .replace(/\s+(?:बताया था|बोला था|कहा था|bataya tha|bola tha)$/iu,"")
    .replace(/\s+(?:में|में है|mein|मध्ये|madhe)$/iu,"");
  if (!/^[\p{L}\p{M}\d-]+(?: +[\p{L}\p{M}\d-]+){0,2}$/u.test(value) ||
      !/\p{L}/u.test(value) || value.length>60 ||
      /\b(?:no|not|yes|maybe|unknown|unsure|anywhere|near me|here|wait|skip|nothing|what|why|how|ignore|call|book|approve|pay|instead|nahi|nahiin|pata|kya|hai|chahiye|or|and|please|membership|know|told|already|whatever|repeat)\b|नहीं|नही|पता|नको|नाही|क्या|कहाँ|चाहिए|कॉल|सदस्यता|मेंबरशिप/iu.test(value)) return;
  if (field==="area" && !change.area && (!change.subject || change.subject===value) &&
      !/\b(?:gym|printer|tomorrow|today|morning|evening|okay|stop|cancel|thanks|later|dont|tell|sorry|said|yes|nope|same|again|it|i)\b|जिम|कल|सुबह|शाम|वही|बताया|बोला/iu.test(value) &&
      (!change.facts || change.facts.category==="general" && !change.facts.service)) return value;
  if (field==="subject" && !change.subject && !change.area) return value;
  if (field==="duration" && /^\d+\s*(?:hours?|hrs?|minutes?|mins?|घंटे|घंटा|मिनट|तास|मिनिटे)$/iu.test(value) &&
      (!change.facts || change.facts.category==="court" && !change.facts.duration)) return value;
  if (field==="model" && !change.area && /\d/u.test(value) &&
      (!change.facts || change.facts.category==="product" && !change.facts.model)) return value;
}

// The model owns the conversation. A generated promise or confirmation
// must never substitute for the application's verified readback.
function claimsOutcome(line:string) {
  return /(?:सही समझ|कर दूँ|हो जाए|हो गयी|हो गई|मिल जाए|होईल|ho jayeg|\b(?:shall I|should I|is that correct|confirmed|will be delivered|booked)\b)/iu.test(line);
}

async function collectRequest(adapter:Planner,text:string,context:PlanningContext) {
  const deadline=AbortSignal.timeout(20000);
  let proposal:string|null=null;
  if (!context.readback) {
    const answer=await adapter.extract(text,undefined,context,deadline);
    const turn=collectionSchema.parse({turn:answer}).turn;
    if ("question" in turn && turn.essential && !claimsOutcome(turn.question) &&
        !context.history?.some(pair=>phraseKey(pair.question)===phraseKey(turn.question))) proposal=turn.question;
    if ("speech" in turn && !claimsOutcome(turn.speech) && !/[?？]/u.test(turn.speech)) return turn;
  }
  // A fresh extraction sees only the actual exchange, never a proposed
  // answer that was withheld. Unknown details remain nullable for review.
  const facts=await adapter.extract(text,undefined,{...context,readback:true},deadline);
  const {needsSpecification,...draft}=readbackFactsSchema.parse(facts);
  return {...draft,clarification:needsSpecification ? proposal : null,removeMandatory:[],removePreferences:[]};
}

export async function resolveTurn(input:unknown, adapter:Planner, now=new Date()):Promise<Enquiry|SpokenReply|FollowUp> {
  const cmd = commandSchema.parse(input);
  if (cmd.type === "edit") return review({...cmd.brief,businessQuestions:undefined}, "manual");
  const old = cmd.type === "answer" ? cmd.previous : undefined;
  const field = old?.missingFields[0];
  const context:PlanningContext = {spokenLanguage:cmd.spokenLanguage,
    businessLanguage:cmd.type==="start" ? cmd.businessLanguage : old?.businessLanguage};
  if (cmd.type==="start" && cmd.history) {
    if (!cmd.spokenLanguage || adapter.provider!=="sarvam") throw new Error("Invalid conversation");
    context.history=cmd.history;
    if (cmd.history.length && voiceReply(cmd.text)==="yes") context.readback=true;
  }
  if (old) {
    const {subject,facts,intent,date,timeWindow,mandatory,preferences,clarification}=old;
    context.previous={subject,facts,intent,date,timeWindow,mandatory,preferences,clarification,areaKnown:!!old.area};
  }
  const evidence=[...(context.history ?? []).map(pair=>pair.user),cmd.text];
  let result:unknown;
  if (context.history) {
    const collected=await collectRequest(adapter,cmd.text,context);
    if ("speech" in collected) return collected;
    result=collected;
  } else {
    result=await adapter.extract(cmd.text,field,context);
  }
  const supportedSpan=(value:string,model=false)=>evidence.some(text=>mentioned(text,value,model));
  const literal=(value:string)=>evidence.some(text=>text.includes(value));
  if (cmd.spokenLanguage && adapter.provider==="sarvam" && result && typeof result==="object" && "speech" in result) {
    const reply=spokenReplySchema.parse(result);
    if (claimsOutcome(reply.speech)) throw new Error("Expected a plan update");
    return reply;
  }
  const change = adapter.provider==="fixture" ?
    {...extractionSchema.parse(result),businessQuestions:undefined,clarification:null,removeMandatory:[] as string[],removePreferences:[] as string[]} :
    conversationSchema.parse(result);
  if (change.subject && change.subject!==old?.subject && !supportedSpan(change.subject))
    throw new Error("Missing subject evidence");
  for (const [key,value] of Object.entries(change.facts ?? {})) {
    if (key === "category" || !value) continue;
    if (old && old.facts.category===change.facts?.category &&
        Object.entries(old.facts).some(([name,entry])=>name===key && entry===value)) continue;
    const supported = key==="model" ? supportedSpan(value,true) || productAcrossTurns(evidence,change.subject,value)
      : key==="service" ? supportedSpan(value) : literal(value);
    if (!supported) throw new Error("Missing fact evidence");
  }
  // Some extractions put the whole subject in facts. Only recover a
  // validated service or a literal category word from the user's own turns.
  if (!change.subject && !old?.subject && change.facts) {
    const facts=change.facts;
    if (facts.category==="general") change.subject=facts.service;
    else {
      const words=evidence.flatMap(text=>text.match(/[\p{L}\p{M}\p{N}_-]+/gu) ?? []);
      change.subject=words.find(word=>word.toLowerCase()===facts.category) ?? null;
    }
  }
  if (change.area && change.area!==old?.area)
    change.area=groundedArea(change.area,evidence,old?.area);
  for (const key of ["mandatory","preferences"] as const)
    change[key]=change[key].map(span=>old?.[key].includes(span) ? span : groundedConstraint(span,evidence));
  const timezone = cmd.type === "start" ? cmd.timezone : cmd.previous.timezone;
  const replacePrice = adapter.provider==="fixture" && (field === "conflict" || /actually|instead|change/i.test(cmd.text))
    && change.mandatory.some(s => /^(under|over|above|below|at most|at least)/i.test(s));
  if (change.removeMandatory.some(s=>!old?.mandatory.includes(s)) ||
      change.removePreferences.some(s=>!old?.preferences.includes(s))) throw new Error("Unknown correction");
  const spoken=cmd.spokenLanguage && adapter.provider==="sarvam";
  const direct=spoken && !change.removeMandatory.length && !change.removePreferences.length &&
    directAnswer(cmd.text,field,change);
  if (direct && field==="area") {
    change.area=direct;
    change.subject=null;
    change.facts=null;
  }
  if (direct && field==="subject") change.subject=direct;
  if (direct && field==="model") change.facts={category:"product",model:direct};
  if (direct && field==="duration") change.facts={category:"court",duration:direct};
  const kept = (old?.mandatory ?? []).filter(s => !change.removeMandatory.includes(s) &&
    (!replacePrice || !/^(under|over|above|below|at most|at least)/i.test(s)));
  const preferred = (old?.preferences ?? []).filter(s=>!change.removePreferences.includes(s));
  const updated = review({
    originalRequest: old?.originalRequest ?? evidence[0], sourceLanguage: old?.sourceLanguage ?? change.sourceLanguage,
    businessLanguage: context.businessLanguage, businessQuestions:change.businessQuestions,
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
  // An early "ready" is recoverable: keep the actual conversation until
  // validation succeeds. Partial extractions never replace the user's words.
  if (context.history && cmd.spokenLanguage) {
    // A proposal only survives when the independent extraction agrees.
    // Never let a proposed question displace a conflict or an unclear time.
    if (change.clarification &&
        (!updated.missingFields.length || replyLanguage(change.clarification,null,cmd.spokenLanguage)===cmd.spokenLanguage) &&
        !alreadyAnswered(updated,cmd.spokenLanguage,change.clarification) &&
        updated.missingFields.every(field=>field==="area"))
      return {question:change.clarification};
    if (updated.missingFields.length) {
      const question=livePrompt(updated,cmd.spokenLanguage).speech;
      // A user may restate the request when asked for the search area.
      if (updated.missingFields[0]==="area" && context.history.length===1 &&
          phraseKey(context.history[0].question)===phraseKey(question)) {
        const language=cmd.spokenLanguage;
        if (language==="hi-IN") return {question:"मैं किस शहर में तलाश करूँ?"};
        if (language==="mr-IN") return {question:"मी कोणत्या शहरात शोधू?"};
        if (language==="en-IN") return {question:"Which city should I search in?"};
      }
      return {question};
    }
    return updated;
  }
  // Ask required questions first. The next turn can reassess any additional
  // ambiguity after that answer, without speaking two questions at once.
  if (updated.missingFields.length || !change.clarification) return updated;
  // Completing the requested field should advance to review. Only a new
  // question about an unresolved detail can extend the conversation.
  if (spoken && ((field && field!=="detail") || claimsOutcome(change.clarification) ||
      (updated.area && /^(?:which city|which area|किस शहर|किस इलाके)\b/iu.test(change.clarification)))) return updated;
  if (spoken && old?.clarification && change.clarification===old.clarification &&
      (change.mandatory.some(value=>!old.mandatory.includes(value)) ||
       change.preferences.some(value=>!old.preferences.includes(value)))) return updated;
  return enquirySchema.parse({...updated,clarification:change.clarification,missingFields:["detail"]});
}

export function nextQuestion(plan: Enquiry) {
  return plan.clarification ?? prompts[plan.missingFields[0]];
}
