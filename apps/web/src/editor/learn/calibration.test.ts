import { ANALYTICAL_ENGINE_INFO } from "@scalelab/analytical-engine";
import { DES_ENGINE_INFO } from "@scalelab/des-engine";
import { CHALLENGES, startChallenge, type Challenge } from "@scalelab/education";
import { HYBRID_ENGINE_INFO } from "@scalelab/hybrid-engine";
import { findCatalog } from "@scalelab/cost-estimator";
import { describe, expect, it } from "vitest";
import { handleRunRequest } from "../../simulation/run/handle-run-request";
import { judgeChallenge, type ChallengeRunner } from "./judge-challenge";

/**
 * The challenges are calibrated against the engines and the price list as they are: a starting
 * architecture that fails, a sensible change that passes (the playability tests), and a budget
 * that the wasteful change does not fit. This record ties that to the versions of the engines and
 * of the price list, and keeps the criteria of each challenge. If an engine, a model, the prices
 * or the criteria change, the test fails with the difference: run the playability tests, and if
 * the challenges are still fair, record the new calibration with
 * `bunx vitest run apps/web/src/editor/learn/calibration -u`.
 */
const RECORD = "./fixtures/challenge-calibration.json";

const runner: ChallengeRunner = {
  run: (input, options) => {
    const response = handleRunRequest({ type: "run", requestId: 1, input, ...options });
    return response.type === "summary"
      ? Promise.resolve(response.summary)
      : Promise.reject(new Error(response.failure.message));
  },
};

const round = (value: number | null | undefined) =>
  value === null || value === undefined ? null : Number(value.toPrecision(6));

function catalogOf(challenge: Challenge) {
  const catalog = findCatalog(challenge.costSettings.catalogId);
  return {
    id: catalog?.id ?? null,
    version: catalog?.version ?? null,
    effectiveDate: catalog?.effectiveDate ?? null,
    prices: (catalog?.prices ?? []).map(
      (price) => `${price.resource}@${price.region}=${String(price.amount)}`,
    ),
  };
}

async function calibrationOf(challenge: Challenge) {
  const judgement = await judgeChallenge(challenge, startChallenge(challenge, "en"), runner, {
    acceptHeavy: true,
  });
  if (judgement.kind !== "judged") {
    throw new Error(`The ${challenge.id} challenge could not be judged: ${judgement.kind}.`);
  }
  const { run, evaluation } = judgement;
  return {
    version: challenge.version,
    criteria: {
      objectives: challenge.objectives,
      budget: challenge.budget,
      costSettings: challenge.costSettings,
    },
    catalog: catalogOf(challenge),
    atStart: {
      verdict: evaluation.verdict,
      p95LatencyMs: round(run.p95LatencyMs),
      errorRatio: round(1 - run.successfulRequests / run.arrivedRequests),
      costForThePeriod: round(evaluation.budget.spent),
    },
  };
}

async function record() {
  const challenges: Record<string, Awaited<ReturnType<typeof calibrationOf>>> = {};
  for (const challenge of CHALLENGES) {
    challenges[challenge.id] = await calibrationOf(challenge);
  }
  return {
    engines: {
      analytical: ANALYTICAL_ENGINE_INFO,
      discreteEvent: DES_ENGINE_INFO,
      hybrid: HYBRID_ENGINE_INFO,
    },
    challenges,
  };
}

describe("calibration of the challenges", () => {
  it("is the one recorded: the engines, the price list, the criteria and how each challenge starts", async () => {
    await expect(`${JSON.stringify(await record(), null, 2)}\n`).toMatchFileSnapshot(RECORD);
  }, 300_000);

  it("covers every challenge, each lost at the start", async () => {
    for (const challenge of CHALLENGES) {
      expect((await calibrationOf(challenge)).atStart.verdict).toBe("failed");
    }
  }, 300_000);
});
