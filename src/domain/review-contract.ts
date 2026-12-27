import { z } from "zod";
import { briefSchema } from "./enquiry.ts";

export const contactId = z.string().regex(/^[a-z][a-z0-9_-]{1,63}$/);
const ids = z.array(contactId).max(10).refine(values => new Set(values).size === values.length);
const revision = z.int().positive();
const reference = { task: z.uuid(), revision, ticket: z.uuid() };
export const liveApproval = z.strictObject({ type: z.literal("approve-live"), confirm: z.literal(true), ...reference });
export const reviewCommand = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("open"), brief: briefSchema }),
  z.strictObject({ type: z.literal("select"), ...reference, selected: ids }),
  z.strictObject({ type: z.literal("area"), ...reference, area: z.string().trim().min(1).max(100) }),
  z.strictObject({ type: z.literal("simulate"), ...reference }),
  liveApproval,
  z.strictObject({ type: z.literal("approve"), ...reference }),
  z.strictObject({ type: z.literal("close"), ...reference }),
]);
export type ReviewCommand = z.infer<typeof reviewCommand>;
export type Reference = Pick<Exclude<ReviewCommand, {type:"open"}>, keyof typeof reference>;

export const business = z.strictObject({
  id: contactId, name: z.string().trim().min(1).max(100),
  category: z.enum(["product","court","gym","housing","general"]),
  area: z.string().trim().min(1).max(100),
  language: z.string().trim().min(1).max(60),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const card = business.extend({
  source: z.enum(["demo", "directory", "lead"]),
  masked: z.string().regex(/^•••• \d{4}$/).nullable(),
  eligibility: z.enum(["simulation only", "lead only", "eligible", "unverified", "opted out"]),
});
export const reviewView = z.strictObject({
  ...reference, area: z.string(), limit: z.int().positive().max(10),
  contacts: z.array(card), selected: ids, questions: z.array(z.string()),
  disclosures: z.array(z.string()), canApprove: z.boolean(),
  expiresAt: z.iso.datetime(),
  result: z.array(z.strictObject({ name: z.string(), reply: z.string() })).nullable(),
  bolna: z.boolean(), executionId: z.uuid().nullable(),
  live: z.boolean(), dispatchState: z.enum(["submitted","reconcile","rejected"]).nullable(),
  rehearsed: z.boolean(),
});
export type ReviewView = z.infer<typeof reviewView>;
