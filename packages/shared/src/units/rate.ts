import { assertFiniteNonNegative, type Brand } from "./brand";
import { convertMillisecondsToSeconds, milliseconds, type Milliseconds } from "./time";

export type RequestsPerSecond = Brand<number, "RequestsPerSecond">;

export function requestsPerSecond(value: number): RequestsPerSecond {
  assertFiniteNonNegative(value, "Rate in requests per second");
  return value as RequestsPerSecond;
}

/** Expected number of requests arriving during a time window at a constant rate. */
export function calculateRequestsInWindow(rate: RequestsPerSecond, window: Milliseconds): number {
  return rate * convertMillisecondsToSeconds(window);
}

/** Mean time between two arrivals. A zero rate has no finite inter-arrival time. */
export function calculateMeanInterArrivalTime(rate: RequestsPerSecond): Milliseconds {
  if (rate === 0) {
    throw new RangeError("A rate of zero requests per second has no finite inter-arrival time");
  }
  return milliseconds(1000 / rate);
}
