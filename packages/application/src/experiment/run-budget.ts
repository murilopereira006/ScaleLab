import { calculateExpectedRequests, type SimulationInput } from "@scalelab/simulation-core";

/**
 * What a run that simulates every request from start to end may cost. The numbers come from the
 * speed measured for the engine (a little under a million events per second on a laptop, see
 * `docs/benchmarks`) and from what a browser tab can hold: a run above the first pair is slow
 * enough that the user is told first, and a run above the second is not started at all.
 */
export const RUN_BUDGET = {
  /** From this many requests or events, the user is asked before the run starts. */
  warnRequests: 100_000,
  warnEvents: 1_000_000,
  /** Above any of these, the run is refused: it would take minutes or exhaust the memory. */
  maxRequests: 2_000_000,
  maxEvents: 15_000_000,
  /** Virtual time of the workload. */
  maxDurationMs: 3_600_000,
  /**
   * The events the engine itself allows when a run was approved: twice the estimate that is
   * refused, so that an estimate that is too low still ends in a stop and not in a frozen page.
   */
  engineMaxEvents: 30_000_000,
} as const;

/** Events each request takes: its arrival and end, and a start and an end for each step. */
const EVENTS_PER_REQUEST_BASE = 2;
const EVENTS_PER_STEP = 2;

export type RunBudgetLimit = "requests" | "events" | "duration";

export interface RunAssessment {
  /** `ok`: run it. `heavy`: ask first. `refused`: do not run it. */
  readonly level: "ok" | "heavy" | "refused";
  readonly expectedRequests: number;
  readonly estimatedEvents: number;
  readonly durationMs: number;
  /** Which limits are passed, for `refused`; which warnings are passed, for `heavy`. */
  readonly exceeded: readonly RunBudgetLimit[];
}

/**
 * Estimates the work of simulating every request of the input, before doing it. The estimate is
 * on the safe side: it counts the retries each connection allows as if every call used them.
 */
export function assessRunBudget(input: SimulationInput): RunAssessment {
  const { workload } = input;
  const expectedRequests = calculateExpectedRequests(workload.profile, workload.durationMs);
  const totalWeight = workload.classMix.reduce((sum, entry) => sum + entry.weight, 0);
  const meanSteps =
    totalWeight === 0
      ? 0
      : workload.classMix.reduce((sum, entry) => {
          const steps =
            input.requestClasses.find((candidate) => candidate.id === entry.requestClassId)?.steps
              .length ?? 0;
          return sum + (steps * entry.weight) / totalWeight;
        }, 0);
  const retryFactor =
    1 + input.edges.reduce((worst, edge) => Math.max(worst, edge.connection.maxRetries), 0);
  const estimatedEvents = Math.ceil(
    expectedRequests * (EVENTS_PER_REQUEST_BASE + EVENTS_PER_STEP * meanSteps * retryFactor),
  );
  const durationMs = workload.durationMs;

  const refused: RunBudgetLimit[] = [];
  if (expectedRequests > RUN_BUDGET.maxRequests) {
    refused.push("requests");
  }
  if (estimatedEvents > RUN_BUDGET.maxEvents) {
    refused.push("events");
  }
  if (durationMs > RUN_BUDGET.maxDurationMs) {
    refused.push("duration");
  }
  const warned: RunBudgetLimit[] = [];
  if (expectedRequests > RUN_BUDGET.warnRequests) {
    warned.push("requests");
  }
  if (estimatedEvents > RUN_BUDGET.warnEvents) {
    warned.push("events");
  }
  const level = refused.length > 0 ? "refused" : warned.length > 0 ? "heavy" : "ok";
  return {
    level,
    expectedRequests,
    estimatedEvents,
    durationMs,
    exceeded: level === "refused" ? refused : warned,
  };
}
