import { z } from "zod";
import type { RandomStream } from "../random";

/**
 * A closed workload: a fixed number of users, each of whom sends a request, waits for the answer,
 * thinks for a while and sends the next one. The load follows from how fast the system answers,
 * unlike an open workload, where requests arrive whether or not it keeps up.
 */
export const closedPopulationSchema = z
  .object({
    users: z.number().int().positive(),
    /** Mean time a user thinks between an answer and the next request, in milliseconds. */
    thinkTimeMs: z.number().nonnegative(),
  })
  .readonly();
export type ClosedPopulation = z.infer<typeof closedPopulationSchema>;

/** The workload models of a run. */
export type WorkloadModel = "open" | "closed";

/** One think time: exponential with the given mean, and none when the mean is zero. */
export function sampleThinkTimeMs(meanMs: number, stream: RandomStream): number {
  return meanMs <= 0 ? 0 : stream.nextExponential(1 / meanMs);
}

/**
 * Requests per second a closed population sends when the system answers in `responseTimeMs`:
 * each user completes a cycle of response plus think time (the interactive response time law).
 */
export function closedThroughputPerSecond(
  population: ClosedPopulation,
  responseTimeMs: number,
): number {
  const cycleMs = responseTimeMs + population.thinkTimeMs;
  return cycleMs === 0 ? Number.POSITIVE_INFINITY : (population.users * 1000) / cycleMs;
}
