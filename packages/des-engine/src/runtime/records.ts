import type { CallId, RequestId } from "../events/simulation-events";

/** A request from the moment it arrives until it ends. */
export interface RequestRecord {
  readonly id: RequestId;
  readonly classIndex: number;
  readonly arrivalMs: number;
}

/** One step of a request being run by one node. */
export interface CallRecord {
  readonly id: CallId;
  readonly requestId: RequestId;
  readonly classIndex: number;
  readonly stepIndex: number;
  /** The call that made this one, or null for the first step. */
  readonly parentCallId: CallId | null;
  /** Position, among the steps this one calls, of the next call to make. */
  nextChild: number;
  /** Whether the call holds one of the concurrency slots of its node. */
  holdsSlot: boolean;
}
