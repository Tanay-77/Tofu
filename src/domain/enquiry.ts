import { z } from "zod";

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
  subject: "Which service or place should I check?",
  model: "Which product model?",
  conflict: "Which price limit should I use?",
  date: "Which date should I check?",
  time: "What time works for you, including AM or PM?",
  area: "Which city or area?",
  duration: "How long do you need the court?",
};

export const briefSchema = z.strictObject({
  originalRequest: line, businessLanguage, sourceLanguage: line, responseLanguage: line,
  intent, subject: optional, area: optional, timezone: zone,
  date: z.iso.date().nullable(), timeWindow: windowSchema.nullable(),
  mandatory: list, preferences: list, facts: factsSchema,
  maximumContacts: limit, allowedActions: z.tuple([z.literal("enquiry")]),
  needsTime: z.boolean(), needsDate: z.boolean(),
});
export const enquirySchema = briefSchema.extend({
  missingFields: z.array(z.enum(Object.keys(prompts) as (keyof typeof prompts)[])),
  questions: list.min(1), provider: z.enum(["fixture", "sarvam", "manual"]),
});
export type Brief = z.infer<typeof briefSchema>;
export type Enquiry = z.infer<typeof enquirySchema>;
export const commandSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("start"), text: line, timezone: zone, businessLanguage, responseLanguage: line }),
  z.strictObject({ type: z.literal("answer"), text: line, previous: enquirySchema }),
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
