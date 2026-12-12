import {
  assessRunBudget,
  mapGraphToSimulationInput,
  type ProjectDraft,
  type RunAssessment,
  type RunSummary,
} from "@scalelab/application";
import {
  evaluateChallenge,
  loadChangesOf,
  type Challenge,
  type ChallengeEvaluation,
  type LoadChange,
} from "@scalelab/education";
import type { SimulationInput } from "@scalelab/simulation-core";
import { RunIncompleteError } from "../../simulation/run/run-client";
import { priceRun } from "./price-run";

/** What a challenge says about a project: how it fared, or why it cannot be judged. */
export type ChallengeJudgement =
  | { readonly kind: "judged"; readonly evaluation: ChallengeEvaluation; readonly run: RunSummary }
  | { readonly kind: "load-changed"; readonly changes: readonly LoadChange[] }
  /** The run is heavy: nothing was run, and the user has to say yes first. */
  | { readonly kind: "needs-confirmation"; readonly assessment: RunAssessment }
  /** The run is past the limits for simulating every request: nothing was run. */
  | { readonly kind: "refused"; readonly assessment: RunAssessment }
  /**
   * The run was stopped by a limit of the engine. It has no result, so it cannot approve the
   * challenge, and the project is not judged by a lighter run instead.
   */
  | { readonly kind: "incomplete"; readonly message: string };

/** The part of a run client the judgement needs, so that a test can stand in for the worker. */
export interface ChallengeRunner {
  readonly run: (
    input: SimulationInput,
    options: { readonly everyRequest: true },
  ) => Promise<RunSummary>;
}

/**
 * Judges the project by the challenge. The run simulates every request from start to end, so the
 * percentiles are measured and not estimated, and the price is the one of the challenge, not the
 * one the learner may have set in the Cost tab: the same architecture is always graded the same
 * way. A project whose load differs from the challenge's is not run at all, and neither is one
 * whose run would be too large; a heavy one waits for the user to accept it. The run is never
 * replaced by a lighter one that would leave the percentiles unmeasured.
 */
export async function judgeChallenge(
  challenge: Challenge,
  draft: ProjectDraft,
  runner: ChallengeRunner,
  options: { readonly acceptHeavy?: boolean } = {},
): Promise<ChallengeJudgement> {
  const changes = loadChangesOf(challenge, draft);
  if (changes.length > 0) {
    return { kind: "load-changed", changes };
  }
  const input = mapGraphToSimulationInput(draft);
  const assessment = assessRunBudget(input);
  if (assessment.level === "refused") {
    return { kind: "refused", assessment };
  }
  if (assessment.level === "heavy" && options.acceptHeavy !== true) {
    return { kind: "needs-confirmation", assessment };
  }
  let run: RunSummary;
  try {
    run = await runner.run(input, { everyRequest: true });
  } catch (error) {
    if (error instanceof RunIncompleteError) {
      return { kind: "incomplete", message: error.message };
    }
    throw error;
  }
  const cost = priceRun(draft, run, challenge.costSettings);
  return { kind: "judged", evaluation: evaluateChallenge(challenge, run, cost), run };
}
