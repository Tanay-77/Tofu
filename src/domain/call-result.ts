import { z } from "zod";

export const terminal = ["completed","no-answer","busy","failed","canceled","stopped","error","balance-low"] as const;
export const callStatus = z.enum(["scheduled","queued","rescheduled","initiated","ringing","in-progress","call-disconnected", ...terminal]);
export function isTerminal(status: string) {
  return terminal.some(value => value === status);
}

export const callResult = z.strictObject({
  id: z.uuid(), status: callStatus,
  duration: z.number().nonnegative().nullable(),
  transcript: z.string().nullable(),
  summary: z.string().nullable(),
  answers: z.array(z.strictObject({
    name: z.string(), answer: z.string().nullable(), confidence: z.number().min(0).max(1).nullable(),
    skipped: z.boolean(),
  })),
});
export type CallResult = z.infer<typeof callResult>;
