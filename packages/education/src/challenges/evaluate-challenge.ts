import {
  evaluateSlo,
  measurementsOf,
  type CostSummary,
  type RunSummary,
  type SloEvaluation,
  type SloStatus,
} from "@scalelab/application";
import type { Challenge } from "./challenge";

/** How the architecture stands against the budget of the challenge. */
export interface BudgetEvaluation {
  /** `unknown` when nothing was priced, or the price is in another currency than the budget. */
  readonly status: SloStatus;
  readonly limit: number;
  readonly currency: string;
  /** What the architecture costs for the period, when it was priced. */
  readonly spent: number | null;
}

export type ChallengeVerdict = "passed" | "failed" | "unknown";

export interface ChallengeEvaluation {
  /**
   * `passed` only when every objective and the budget are met; `failed` as soon as one is
   * violated; `unknown` when none is violated but something could not be measured. A run that
   * did not measure something never passes by silence.
   */
  readonly verdict: ChallengeVerdict;
  readonly objectives: SloEvaluation;
  readonly budget: BudgetEvaluation;
}

function evaluateBudget(challenge: Challenge, cost: CostSummary | null): BudgetEvaluation {
  const { limit, currency } = challenge.budget;
  if (cost?.currency !== currency) {
    return { status: "unknown", limit, currency, spent: null };
  }
  return {
    status: cost.period <= limit ? "met" : "violated",
    limit,
    currency,
    spent: cost.period,
  };
}

/**
 * Judges a run of the learner's project by the challenge: the objectives (latency, errors,
 * availability and whatever else the challenge names) and the budget. It only reads the numbers it
 * is given, so the same run always gets the same verdict, and a figure that was not measured (such
 * as a percentile of a run that was partly estimated) leaves the verdict open instead of passing.
 */
export function evaluateChallenge(
  challenge: Challenge,
  run: RunSummary,
  cost: CostSummary | null,
): ChallengeEvaluation {
  const objectives = evaluateSlo(challenge.objectives, measurementsOf(run, cost));
  const budget = evaluateBudget(challenge, cost);
  const statuses = [objectives.status, budget.status];
  const verdict: ChallengeVerdict = statuses.includes("violated")
    ? "failed"
    : statuses.includes("unknown")
      ? "unknown"
      : "passed";
  return { verdict, objectives, budget };
}
