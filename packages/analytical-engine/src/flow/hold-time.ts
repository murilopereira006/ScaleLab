import type { CallTreeStep } from "@scalelab/simulation-core";

/** What a step costs when it runs. */
export interface StepTiming {
  /** Time spent at the component itself: waiting for CPU plus the CPU work, in milliseconds. */
  readonly ownTimeMs: number;
  /** Probability that the step runs, given that its caller ran (for example a cache miss). */
  readonly probabilityGivenParent: number;
  /**
   * Time the step waits for a slot at its component before it starts, in milliseconds. The
   * caller is still holding its own slot during that wait, but the step is not holding one yet.
   */
  readonly queueingDelayMs?: number;
}

/**
 * How long each step keeps its concurrency slot, in milliseconds.
 *
 * A caller does not use CPU while it waits for a dependency, but it keeps its slot: the hold
 * time of a step is its own time plus, for each synchronous call it makes, the network latency
 * and the hold time of the callee, weighted by the probability that the call happens.
 * Asynchronous calls (through a queue) are not waited for and add nothing.
 */
export function calculateHoldTimes(
  tree: readonly CallTreeStep[],
  timings: readonly StepTiming[],
): number[] {
  const holdTimes = timings.map((timing) => timing.ownTimeMs);
  // Callees always come after their caller, so walking backwards sees each callee first.
  for (let index = tree.length - 1; index >= 0; index -= 1) {
    const step = tree[index];
    const timing = timings[index];
    if (
      step === undefined ||
      timing === undefined ||
      step.parentIndex === null ||
      step.isAsynchronous
    ) {
      continue;
    }
    if (timing.probabilityGivenParent === 0) {
      continue;
    }
    const callerHold = holdTimes[step.parentIndex] ?? 0;
    holdTimes[step.parentIndex] =
      callerHold +
      timing.probabilityGivenParent *
        (step.routeLatencyMs + (timing.queueingDelayMs ?? 0) + (holdTimes[index] ?? 0));
  }
  return holdTimes;
}
