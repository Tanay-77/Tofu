import "server-only";
import type { Planner } from "@/domain/planning";
import { chatPayload, readCompletion } from "@/domain/chat-contract";
import { PlanningUnavailable } from "@/domain/planning-error";

export function sarvam(key: string): Planner {
  return {
    provider: "sarvam",
    async extract(text, field, context) {
      const response = await fetch("https://api.sarvam.ai/v2/chat/completions", {
        method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
        headers: { "Content-Type": "application/json", "api-subscription-key": key },
        body: JSON.stringify(chatPayload(text, field, context)),
      }).catch(()=>{throw new PlanningUnavailable();});
      return readCompletion(response);
    },
  };
}
