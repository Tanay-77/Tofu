import "server-only";
import { z } from "zod";
import { callResult, callStatus, isTerminal, type CallResult } from "../../domain/call-result.ts";
import type { CallRequest, VoiceCallProvider } from "../../domain/voice-call";
import { InvalidCall } from "./voice-call.ts";

export const bolnaSettings = z.strictObject({
  key: z.string().trim().min(1), agent: z.uuid(), phone: z.e164(),
});
export type BolnaSettings = z.infer<typeof bolnaSettings>;
const queued = z.object({ execution_id:z.uuid(), status:z.literal("queued") });
const object = z.record(z.string(), z.unknown());
const scalar = z.union([z.string(), z.number(), z.boolean()]);
const execution = z.object({
  id:z.uuid(), agent_id:z.uuid(), status:callStatus,
  conversation_duration:z.number().nonnegative().nullish(),
  transcript:z.string().nullish(), summary:z.string().nullish(),
  extracted_data:object.nullish(), node_extracted_data:object.nullish(),
});
const extraction = z.object({
  subjective: scalar.nullish(), objective:scalar.nullish(),
  confidence:z.number().min(0).max(1).nullish(),
  status:z.enum(["completed","skipped"]).nullish(),
  validation:z.object({is_valid:z.boolean()}).nullish(),
});

function visible(value: string | null | undefined, config: BolnaSettings) {
  if (!value?.trim() || value.trim().toLowerCase() === "null") return null;
  return value.replaceAll(config.key, "[private]").replaceAll(config.phone,"[phone]")
    .replace(/\+?\d(?:[\s().-]*\d){8,14}/g, "[phone]")
    .replace(/\S+@\S+\.\S+/g, "[email]").replace(/https?:\/\/\S+/gi, "[link]");
}

function answersFrom(raw: Record<string, unknown>, config: BolnaSettings) {
  const answers: CallResult["answers"] = [];
  function append(label: string, value: unknown) {
    if (/password|secret|token|api.?key|address|phone|email|recording|authorization/i.test(label)) return;
    const simple = scalar.safeParse(value);
    const parsed = extraction.safeParse(simple.success ? { subjective:simple.data } : value);
    const name = visible(label,config);
    if (!name || !parsed.success) return;
    const item = parsed.data;
    const skipped = item.status === "skipped" || item.validation?.is_valid === false;
    const values = [item.objective, item.subjective].map(v => visible(v == null ? null : String(v),config)).filter(Boolean);
    const answer = skipped ? null : [...new Set(values)].join(" · ") || null;
    if (answer || skipped) answers.push({ name, answer, skipped, confidence:item.confidence ?? null });
  }
  for (const [category, content] of Object.entries(raw)) {
    const group = object.safeParse(content);
    if (!group.success || "subjective" in group.data || "objective" in group.data) append(category,content);
    else for (const [name, item] of Object.entries(group.data)) append(category + " / " + name,item);
  }
  return answers;
}

async function read(response: Response): Promise<unknown> {
  if (!response.ok || !response.body) throw new Error("Bolna unavailable");
  const reader = response.body.getReader();
  const blocks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > 1048576) {
      await reader.cancel();
      throw new Error("Response too large");
    }
    blocks.push(part.value);
  }
  return JSON.parse(Buffer.concat(blocks).toString("utf8"));
}

export class BolnaVoiceCallProvider implements VoiceCallProvider {
  private config: BolnaSettings;
  private send: typeof fetch;
  constructor(settings: BolnaSettings, send: typeof fetch) {
    this.config = bolnaSettings.parse(settings);
    this.send = send;
  }

  private request(path: string, payload?: object) {
    return this.send("https://api.bolna.ai" + path, {
      method: payload ? "POST" : "GET", redirect:"error", cache:"no-store",
      signal:AbortSignal.timeout(10000),
      headers: { Authorization:"Bearer " + this.config.key, "Content-Type":"application/json" },
      body:payload ? JSON.stringify(payload) : undefined,
    });
  }

  async create(request: CallRequest) {
    const { agent, phone } = this.config;
    if (request.destination !== phone || !request.context) throw new InvalidCall();
    const response = await this.request("/call", {
      agent_id:agent, recipient_phone_number:phone,
      user_data: {
        business_details:request.context.business,
        user_requirements:request.context.requirements,
        enquiry_questions:request.questions.map((question,i) => (i+1) + ". " + question).join("\n"),
      },
    });
    if ([400,401,403,404,422,429].includes(response.status)) throw new InvalidCall();
    const data = queued.parse(await read(response));
    return { providerId:data.execution_id };
  }

  async retrieve(id: string): Promise<CallResult> {
    const data = execution.parse(await read(await this.request("/executions/" + z.uuid().parse(id))));
    if (data.id !== id || data.agent_id !== this.config.agent) throw new Error("Execution mismatch");
    const done = isTerminal(data.status);
    const answers = done ? [
      ...answersFrom(data.extracted_data ?? {}, this.config),
      ...answersFrom(data.node_extracted_data ?? {}, this.config),
    ] : [];
    return callResult.parse({
      id, status:data.status, answers,
      duration:done ? data.conversation_duration ?? null : null,
      transcript:done ? visible(data.transcript,this.config) : null,
      summary:done ? visible(data.summary,this.config) : null,
    });
  }
}
