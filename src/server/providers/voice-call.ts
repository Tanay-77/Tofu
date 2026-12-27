import "server-only";
import { z } from "zod";
import type { CallRequest, VoiceCallProvider, Callback } from "../../domain/voice-call";

const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const providerId = z.string().trim().min(1).max(200);
export const sarvamSettings = z.strictObject({
  org: identifier, workspace: identifier, agent: identifier, version: z.int().positive(),
  connection: identifier, from: z.e164(), key: z.string().trim().min(1),
  webhook: z.url({ protocol: /^https$/ }).refine(value => {
    const url = new URL(value);
    return !url.search && !url.hash && !url.username && !url.password && url.pathname === "/api/webhooks/sarvam";
  }),
});
export type Settings = z.infer<typeof sarvamSettings>;

export class MockVoiceCallProvider implements VoiceCallProvider {
  readonly requests: CallRequest[] = [];
  async create(request: CallRequest) {
    this.requests.push(structuredClone(request));
    return { providerId: "mock-" + request.correlation };
  }
}

export class InvalidCall extends Error {}

export class SarvamVoiceCallProvider implements VoiceCallProvider {
  private settings: Settings;
  private send: typeof fetch;
  constructor(settings: Settings, send: typeof fetch) {
    this.settings = sarvamSettings.parse(settings);
    this.send = send;
  }

  async create(request: CallRequest) {
    const s = this.settings;
    const url = "https://apps.sarvam.ai/api/outbounds/v1/orgs/" + s.org +
      "/workspaces/" + s.workspace + "/outbounds";
    const response = await this.send(url, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json", "X-API-Key": s.key },
      body: JSON.stringify({
        app_config: {
          app_id: s.agent, app_version: s.version,
          connection_config: { connection_id: s.connection, agent_phone_number: s.from },
          agent_variables: {
            enquiry_questions: JSON.stringify(request.questions),
            permitted_details: JSON.stringify(request.disclosures),
          },
        },
        user_config: { user_phone_number: z.e164().parse(request.destination) },
        webhook_config: { url: s.webhook, metadata: { tofu_attempt: request.correlation } },
      }),
    });
    if (response.status === 422) throw new InvalidCall();
    if (response.status !== 200) throw new Error("Unknown dispatch outcome");
    const data = z.object({ attempt_id: providerId }).parse(await response.json());
    return { providerId: data.attempt_id };
  }
}

const webhook = z.object({
  attempt_id: providerId,
  status: z.enum(["connected", "no_answer", "busy", "failed"]),
  channel_info: z.object({
    channel_type: z.literal("v2v"), channel_provider: z.string().min(1).max(100),
    agent_phone_number: z.e164(),
  }),
  app_id: identifier, app_version: z.int().positive(),
  duration: z.number().nonnegative().nullish(), interaction_id: z.string().nullish(),
  failure_reason: z.string().nullish(),
  final_agent_variables: z.record(z.string(), z.unknown()).nullish(),
  webhook_config: z.object({ url: z.string(), metadata: z.object({ tofu_attempt: z.uuid() }) }),
  interaction_transcript: z.array(z.object({
    role: z.enum(["user","agent"]), en_text: z.string(),
  })).nullish(),
});

export function parseCallback(input: unknown, expected: Pick<Settings,"agent"|"version"|"from"|"webhook">): Callback {
  const data = webhook.parse(input);
  if (data.app_id !== expected.agent || data.app_version !== expected.version ||
      data.channel_info.agent_phone_number !== expected.from || data.webhook_config.url !== expected.webhook)
    throw new Error("Mismatched callback");
  const answers: Callback["answers"] = {};
  const v = data.final_agent_variables;
  if (data.status === "connected" && v) {
    if (typeof v.available === "boolean") answers.available = v.available;
    if (typeof v.gst_included === "boolean") answers.gstIncluded = v.gst_included;
    if (typeof v.stop_requested === "boolean") answers.stopRequested = v.stop_requested;
    const amount = z.int().min(0).max(1000000000).safeParse(v.total_paise);
    if (amount.success) answers.totalPaise = amount.data;
  }
  const usable = !answers.stopRequested && (answers.available !== undefined || answers.totalPaise !== undefined);
  return {
    correlation: data.webhook_config.metadata.tofu_attempt, providerId: data.attempt_id,
    status: data.status === "connected" && !usable ? "incomplete" : data.status, answers,
  };
}
