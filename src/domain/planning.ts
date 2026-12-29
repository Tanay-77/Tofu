import { briefSchema, commandSchema, conversationSchema, enquirySchema, extractionSchema, prompts,
  collectionSchema, type FollowUp, type VoiceHistory, spokenReplySchema, type SpokenReply, type Brief, type Enquiry, type Extraction } from "./enquiry.ts";
import { productPhrasing } from "./product-mentions.ts";
import { voiceReply } from "./voice-turn.ts";

export type PlanningContext = {
  spokenLanguage?:string;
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
  const missingFields: Enquiry["missingFields"] = [];
  if (!b.subject) missingFields.push("subject");
  if (b.facts.category === "product" && !b.facts.model) missingFields.push("model");
  if (conflict(b.mandatory)) missingFields.push("conflict");
  if (b.needsDate && !b.date) missingFields.push("date");
  if (b.needsTime && !b.timeWindow) missingFields.push("time");
  if (!b.area) missingFields.push("area");
  if (b.facts.category === "court" && b.needsTime && !b.facts.duration) missingFields.push("duration");
  if (b.clarification) missingFields.push("detail");
  const questions = {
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

// Recipient selection belongs to discovery and review. Never ask the user to
// supply a candidate when the business category is already known.
function asksForBusiness(line:string) {
  const venue="(?:gyms?|जिम|जिम्स|व्यायामशाळा|gymnasium|business|provider|venue|shop|store|branch|clinic|salon|hotel|dentist|दुकान|शाखा|क्लिनिक|होटल|डेंटिस्ट)";
  const which="(?:which|what|kis|kaun sa|kaun se|kons[ae]|किस|कौन सा|कौन से|किसी खास|कोणत्या|कोणते|कोणती)";
  return new RegExp(which+"\\s+(?:(?:particular|specific|खास|विशेष)\\s+)?"+venue+"(?=\\s|[?？.,]|मध्ये|ची|चे|चा|$)","iu").test(line)
    || new RegExp(venue+"\\s+(?:name|का नाम|चे नाव|ka naam)","iu").test(line)
    || /\b(?:name of (?:the |a )?|any (?:specific|particular) )(?:gym|business|shop|store|clinic|provider|venue)\b/iu.test(line);
}

function optionalQuestion(question:string) {
  return /\b(?:why|what for|what purpose|intended use|use .{1,35} for|purpose of|kis (?:kaam|kam|liye)|kyu[n]?)\b|किस (?:काम|लिए|उद्देश्य)|क्यों|कशासाठी|कशाकरिता/iu.test(question)
    || /\b(?:your budget|your preferences?|preferred time|how soon|budget kya)\b|आपका बजट|तुमचे बजेट/iu.test(question);
}

function alreadyAnswered(question:string,updated:Enquiry) {
  if (updated.area && /\b(?:which|what) (?:city|area|location)|किस (?:शहर|इलाके)|कोणत्या (?:शहर|भाग)|kaun (?:se|sa) (?:shahar|shehar|city)/iu.test(question)) return true;
  if (updated.subject && /which service or place|किस (?:चीज़|सेवा) या|कशाबद्दल चौकशी/iu.test(question)) return true;
  return updated.facts.category==="product" && !!updated.facts.model && /which (?:product )?model|कौन सा मॉडल|कोणतं मॉडेल/iu.test(question);
}

// The model can ask for a missing fact. Only the application can read back
// an enquiry for confirmation. Never treat a chat message as a call result.
function needsReadback(reply:SpokenReply|FollowUp,history:VoiceHistory) {
  if ("speech" in reply && history.length) return true;
  const line="speech" in reply ? reply.speech : reply.question;
  if (asksForBusiness(line) || optionalQuestion(line)) return true;
  return /(?:सही समझ|सही है|ठीक है|आगे बढ़|कर दूँ|करूं|हो जाए|हो गयी|हो गई|मिल जाए|बरोबर|पुढे जाऊ|sahi hai|theek hai|ho jayeg|\b(?:shall I|should I|is that|is this|do you want me to|correct|proceed|confirmed|will be delivered|booked)\b)/iu.test(line)
    || ("speech" in reply && /[?？\d]|delivery|डिलीवरी|डिलिव्हरी/iu.test(line));
}

export async function resolveTurn(input:unknown, adapter:Planner, now=new Date()):Promise<Enquiry|SpokenReply|FollowUp> {
  const cmd = commandSchema.parse(input);
  if (cmd.type === "edit") return review(cmd.brief, "manual");
  const old = cmd.type === "answer" ? cmd.previous : undefined;
  const field = old?.missingFields[0];
  const context:PlanningContext = {spokenLanguage:cmd.spokenLanguage};
  if (cmd.type==="start" && cmd.history) {
    if (!cmd.spokenLanguage || adapter.provider!=="sarvam") throw new Error("Invalid conversation");
    context.history=cmd.history;
    if (cmd.history.length && voiceReply(cmd.text)==="yes") context.readback=true;
  }
  if (old) {
    const {subject,facts,intent,date,timeWindow,mandatory,preferences,clarification}=old;
    context.previous={subject,facts,intent,date,timeWindow,mandatory,preferences,clarification,areaKnown:!!old.area};
  }
  const deadline=context.history ? AbortSignal.timeout(20000) : undefined;
  let result = await adapter.extract(cmd.text,field,context,deadline);
  const evidence=[...(context.history ?? []).map(pair=>pair.user),cmd.text];
  if (context.history) {
    if (!context.readback) {
      const collected=collectionSchema.parse({turn:result}).turn;
      if ("question" in collected || "speech" in collected) {
        if (!needsReadback(collected,context.history)) {
          if ("speech" in collected) return collected;
          // Let the validated plan determine whether scheduling or a budget
          // conflict really needs a question. Do not speak optional prompts.
          if (!["optional","slot","conflict"].includes(collected.need))
            return {question:collected.question};
        }
        // Discard the generated wording. Extract from the user's turns only.
        result=await adapter.extract(cmd.text,field,{...context,readback:true},deadline);
      }
    }
    result={...extractionSchema.parse(result),clarification:null,removeMandatory:[],removePreferences:[]};
  }
  const supportedSpan=(value:string,model=false)=>evidence.some(text=>mentioned(text,value,model));
  const literal=(value:string)=>evidence.some(text=>text.includes(value));
  if (cmd.spokenLanguage && adapter.provider==="sarvam" && result && typeof result==="object" && "speech" in result) {
    const reply=spokenReplySchema.parse(result);
    if (old && needsReadback(reply,[])) throw new Error("Expected a plan update");
    return reply;
  }
  const change = adapter.provider==="fixture" ?
    {...extractionSchema.parse(result),clarification:null,removeMandatory:[],removePreferences:[]} :
    conversationSchema.parse(result);
  if (change.subject && change.subject!==old?.subject && !supportedSpan(change.subject))
    throw new Error("Missing subject evidence");
  for (const [key,value] of Object.entries(change.facts ?? {})) {
    if (key === "category" || !value) continue;
    if (old && old.facts.category===change.facts?.category &&
        Object.entries(old.facts).some(([name,entry])=>name===key && entry===value)) continue;
    const supported = key === "model" || key === "service"
      ? supportedSpan(value,key === "model") : literal(value);
    if (!supported) throw new Error("Missing fact evidence");
  }
  if (change.area && change.area!==old?.area && !literal(change.area))
    throw new Error("Missing area evidence");
  for (const key of ["mandatory","preferences"] as const)
    if (change[key].some(span=>!literal(span) && !old?.[key].includes(span)))
      throw new Error("Missing evidence");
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
  // Keep a literal gym search in the gym directory even if the provider
  // returned a bare subject without category facts.
  if (!change.subject && !old?.subject && change.facts?.category==="gym") {
    change.subject=evidence.map(text=>text.match(/(?<![\p{L}\p{M}])(?:gyms?|जिम)(?![\p{L}\p{M}])/iu)?.[0]).find(Boolean) ?? null;
  }
  if (change.subject && /^(?:gyms?|जिम|व्यायामशाळा)$/iu.test(change.subject) &&
      (!change.facts || change.facts.category==="general" && (!change.facts.service || change.facts.service===change.subject)))
    change.facts={category:"gym",membership:null};
  const kept = (old?.mandatory ?? []).filter(s => !change.removeMandatory.includes(s) &&
    (!replacePrice || !/^(under|over|above|below|at most|at least)/i.test(s)));
  const preferred = (old?.preferences ?? []).filter(s=>!change.removePreferences.includes(s));
  const updated = review({
    originalRequest: old?.originalRequest ?? evidence[0], sourceLanguage: old?.sourceLanguage ?? change.sourceLanguage,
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
  if (asksForBusiness(change.clarification) || optionalQuestion(change.clarification)) return updated;
  if (spoken && alreadyAnswered(change.clarification,updated)) return updated;
  if (spoken && old?.clarification && change.clarification===old.clarification &&
      (change.mandatory.some(value=>!old.mandatory.includes(value)) ||
       change.preferences.some(value=>!old.preferences.includes(value)))) return updated;
  return enquirySchema.parse({...updated,clarification:change.clarification,missingFields:["detail"]});
}

export function nextQuestion(plan: Enquiry) {
  return plan.clarification ?? prompts[plan.missingFields[0]];
}
