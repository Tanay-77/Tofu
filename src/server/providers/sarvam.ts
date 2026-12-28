import "server-only";
import type { Planner } from "../../domain/planning.ts";
import { chatPayload, needsExtraction, readCompletion } from "../../domain/chat-contract.ts";
import { PlanningUnavailable } from "../../domain/planning-error.ts";

export function sarvam(key: string, send:typeof fetch=fetch): Planner {
  return {
    provider: "sarvam",
    async extract(text, field, context) {
      const signal = AbortSignal.timeout(20000);
      const request = (jsonOnly:boolean) => send("https://api.sarvam.ai/v2/chat/completions", {
        method:"POST", cache:"no-store", redirect:"error", signal,
        headers:{ "Content-Type":"application/json", "api-subscription-key":key },
        body:JSON.stringify(chatPayload(text,field,context,jsonOnly)),
      });
      try {
        let response = await request(false);
        // Only a rejected request gets a second format, within the original deadline.
        if (response.status===400 || response.status===422) {
          await response.body?.cancel();
          response = await request(true);
        }
        return await readCompletion(response,!!context?.spokenLanguage,needsExtraction(text,context ?? {}));
      } catch (error) {
        if (signal.aborted || (error instanceof Error && error.name==="TimeoutError"))
          throw new PlanningUnavailable("timeout");
        if (error instanceof TypeError) throw new PlanningUnavailable("connection");
        throw error;
      }
    },
  };
}
