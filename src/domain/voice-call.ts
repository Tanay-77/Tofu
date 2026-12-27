export type ApprovedCall = {
  context?: { business: string; requirements: string };
  task: string;
  revision: number;
  owner: string;
  operator: string;
  contactId: string;
  destination: string;
  questions: string[];
  disclosures: string[];
  expires: number;
  limit: 1;
};

export type CallRequest = Pick<ApprovedCall, "context" | "destination" | "questions" | "disclosures"> & {
  correlation: string;
};

export interface VoiceCallProvider {
  create(request: CallRequest): Promise<{ providerId: string }>;
}

export type DispatchState = "submitted" | "reconcile" | "rejected";
export type DispatchReceipt = DispatchState | { executionId: string };
export interface Pilot {
  kind?: "bolna";
  available(id: string, destination: string): boolean;
  dispatch(call: ApprovedCall, recheck: () => void): Promise<DispatchReceipt>;
}

export type Callback = {
  correlation: string;
  providerId: string;
  status: "connected" | "incomplete" | "busy" | "no_answer" | "failed";
  answers: { available?: boolean; totalPaise?: number; gstIncluded?: boolean; stopRequested?: boolean };
};
