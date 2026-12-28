// No provider payloads, user text or credentials cross the error boundary.
export const planningMessages = {
  configuration:"Check TOFU_PLANNER and SARVAM_API_KEY in Vercel Production.",
  access:"Sarvam denied chat access. Check the Vercel key and model permissions.",
  billing:"Check the Sarvam account balance for the Vercel key.",
  limit:"Sarvam’s chat limit was reached. Wait before trying again.",
  model:"The Sarvam chat endpoint or model was not found.",
  request:"Sarvam rejected the planning request. Check the deployed planner version.",
  timeout:"Planning timed out. Please try again.",
  connection:"Couldn’t reach the planning service. Check the connection.",
  unavailable:"The planning service is temporarily unavailable.",
};
export type PlanningReason = keyof typeof planningMessages;
export class PlanningUnavailable extends Error {
  readonly reason:PlanningReason;
  constructor(reason:PlanningReason="unavailable") {
    super(planningMessages[reason]);
    this.reason=reason;
  }
  static fromStatus(status:number) {
    const reasons:Partial<Record<number,PlanningReason>> = {
      400:"request",401:"access",402:"billing",403:"access",404:"model",
      408:"timeout",422:"request",429:"limit",504:"timeout",
    };
    return new PlanningUnavailable(reasons[status]);
  }
  static fromResponse(data:unknown,status:number) {
    if (data && typeof data==="object" && "reason" in data &&
      typeof data.reason==="string" && Object.hasOwn(planningMessages,data.reason))
      return new PlanningUnavailable(data.reason as PlanningReason);
    return PlanningUnavailable.fromStatus(status);
  }
}
