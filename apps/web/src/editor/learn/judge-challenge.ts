import {
  mapGraphToSimulationInput,
  type ProjectDraft,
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
import { priceRun } from "./price-run";

/** What a challenge says about a project: how it fared, or why it cannot be judged. */
export type ChallengeJudgement =
  | { readonly kind: "judged"; readonly evaluation: ChallengeEvaluation; readonly run: RunSummary }
  | { readonly kind: "load-changed"; readonly changes: readonly LoadChange[] };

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
 * way. A project whose load differs from the challenge's is not run at all.
 */
export async function judgeChallenge(
  challenge: Challenge,
  draft: ProjectDraft,
  runner: ChallengeRunner,
): Promise<ChallengeJudgement> {
  const changes = loadChangesOf(challenge, draft);
  if (changes.length > 0) {
    return { kind: "load-changed", changes };
  }
  const run = await runner.run(mapGraphToSimulationInput(draft), { everyRequest: true });
  const cost = priceRun(draft, run, challenge.costSettings);
  return { kind: "judged", evaluation: evaluateChallenge(challenge, run, cost), run };
}
