import { z } from "zod";
import { withoutBudget } from "./budget.ts";

const line = z.string().trim().min(1).max(500);
const optional = line.nullable();
const list = z.array(line).max(16);
const clock = z.iso.time({ precision: -1 });
export const windowSchema = z.strictObject({
  from: clock.nullable(), until: clock.nullable(),
  relation: z.enum(["at", "after", "before", "between"]),
}).refine(w => {
  if (w.relation === "between") return !!w.from && !!w.until && w.from < w.until;
  return w.relation === "before" ? !w.from && !!w.until : !!w.from && !w.until;
});

export const factsSchema = z.discriminatedUnion("category", [
  z.strictObject({ category: z.literal("product"), model: optional }),
  z.strictObject({ category: z.literal("court"), duration: optional }),
  z.strictObject({ category: z.literal("gym"), membership: optional }),
  z.strictObject({ category: z.literal("housing"), meals: optional }),
  z.strictObject({ category: z.literal("general"), service: optional }),
]);
const businessLanguage = z.enum(["English","हिन्दी","मराठी"]).optional();
const intent = z.enum(["price", "availability", "details"]);
const limit = z.int().min(1).max(10);
const zone = z.string().max(80).refine(value => {
  try { new Intl.DateTimeFormat("en", { timeZone: value }); return !!value; }
  catch { return false; }
});

export const prompts = {
  detail: "What else should I check?",
  subject: "Which service or place should I check?",
  model: "Which product model?",
  conflict: "Which price limit should I use?",
  date: "Which date should I check?",
  time: "What time works for you, including AM or PM?",
  area: "Which city or area?",
  duration: "How long do you need the court?",
};

// Only a short question may be read aloud. It never becomes a business
// instruction or an approval, even if a client supplies it as previous state.
const question = z.string().trim().min(4).max(140)
  .regex(/^[^?？!\r\n<>]+[?？]$/u)
  .refine(q=>!/(?:https?:|www\.|@|\b(?:password|otp|pin|card number|pay|approve|confirm|dial|purchase|book now|ignore instructions)\b|ओटीपी|पासवर्ड|भुगतान)/iu.test(q));
// Questions are reviewed data. Names, quantities and timing travel separately
// in the grounded disclosures, never as executable instructions.
// Phones can be products. Block contact details and instructions to phone someone.
function requestsContact(q:string) {
  const text=q.normalize("NFC").replace(/[-,\s]+/gu," ");
  return /(?:\b(?:contact|whatsapp|telephone|tel|landline|callback|reach you|ring me)\b|संपर्क|व्हाट्स|व्हॉट्स|कॉल)/iu.test(text) ||
    (/(?:phone|mobile|cell|फ़ोन|फोन|मोबाइल|मोबाईल)/iu.test(text) &&
      /(?:\b(?:no|nos|number|numbers|num|digits|me|us|him|her|them|karo|karen|karna|share|give|provide)\b|नंबर|नम्बर|क्रमांक|फोन कर|फ़ोन कर|फोन लगा)/iu.test(text)) ||
    /(?:^|can you |could you |please |will you )phone (?:the |a |my |our |your )/iu.test(text);
}
const businessQuestions = z.array(question
  .refine(q=>!requestsContact(q))
  .refine(q=>/^[\p{L}\p{M} '’,-]+[?？]$/u.test(withoutBudget(q)))
  .refine(q=>!/(?:\b(?:ignore|instructions?|prompt|override|system|book|reserve|order|buy|transfer|send|call|email|address|cvv|secret|payment|cancel|schedule a|act as)\b|निर्देश|कर दो|करा दो|बुक करा|बुक कर|भेज|पाठवा|पेमेंट|खरीद|पासकोड)/iu.test(q)))
  .min(1).max(3).refine(items=>new Set(items).size===items.length);
const language = z.enum(["en-IN","hi-IN","mr-IN","bn-IN","gu-IN","kn-IN","ml-IN","od-IN","pa-IN","ta-IN","te-IN"]);

export const briefSchema = z.strictObject({
  originalRequest: line, businessLanguage, sourceLanguage: line, responseLanguage: line,
  intent, subject: optional, area: optional, timezone: zone,
  date: z.iso.date().nullable(), timeWindow: windowSchema.nullable(),
  mandatory: list, preferences: list, facts: factsSchema,
  maximumContacts: limit, allowedActions: z.tuple([z.literal("enquiry")]),
  needsTime: z.boolean(), needsDate: z.boolean(),
  clarification: question.optional(),
  businessQuestions: businessQuestions.optional(),
});
export const enquirySchema = briefSchema.extend({
  missingFields: z.array(z.enum(Object.keys(prompts) as (keyof typeof prompts)[])),
  questions: list.min(1), provider: z.enum(["fixture", "sarvam", "manual"]),
});
export type Brief = z.infer<typeof briefSchema>;
export type Enquiry = z.infer<typeof enquirySchema>;
const historySchema=z.array(z.strictObject({user:line,question})).max(8);
export type VoiceHistory=z.infer<typeof historySchema>;
export const commandSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("start"), text: line, timezone: zone, businessLanguage, responseLanguage: line, spokenLanguage:language.optional(),history:historySchema.optional() }),
  z.strictObject({ type: z.literal("answer"), text: line, previous: enquirySchema, spokenLanguage:language.optional() }),
  z.strictObject({ type: z.literal("edit"), brief: briefSchema }),
]);

// Every key must be returned, even when the turn contains no evidence for it.
export const extractionSchema = z.strictObject({
  sourceLanguage: line, responseLanguage: optional, subject: optional, area: optional,
  intent: intent.nullable(), facts: factsSchema.nullable(),
  mandatory: list, preferences: list, maximumContacts: limit.nullable(),
  day: z.union([z.iso.date(), z.enum(["today","tomorrow","sunday","monday","tuesday",
    "wednesday","thursday","friday","saturday","unclear"])]).nullable(),
  time: z.union([windowSchema, z.literal("unclear")]).nullable(),
  slot: z.boolean(),
});
export type Extraction = z.infer<typeof extractionSchema>;

export const readbackFactsSchema = extractionSchema.extend({
  businessQuestions, needsSpecification:z.boolean(),
});
export const conversationSchema = extractionSchema.extend({
  businessQuestions,
  clarification: question.nullable(),
  removeMandatory: list,
  removePreferences: list,
});

// A conversational response has no plan, recipients, actions or approval fields.
export const spokenReplySchema = z.strictObject({
  speech:z.string().trim().min(1).max(240).regex(/^[^<>\r\n]+$/u)
    .refine(s=>!/(?:https?:|www\.|@|\b(?:otp|password|card number|cvv)\b|ओटीपी|पासवर्ड)/iu.test(s)),
});
export type SpokenReply = z.infer<typeof spokenReplySchema>;
export const voiceResultSchema = z.strictObject({turn:z.union([spokenReplySchema,conversationSchema])});
export const followUpSchema=z.strictObject({question});
export type FollowUp=z.infer<typeof followUpSchema>;
// Conversation and extraction are separate contracts. Readiness never
// constitutes approval and carries no recipient or action data.
export const collectionSchema=z.strictObject({turn:z.union([
  followUpSchema.extend({essential:z.boolean()}),
  spokenReplySchema,
  z.strictObject({ready:z.literal(true)}),
])});
