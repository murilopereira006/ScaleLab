import { DEFAULT_COST_ASSUMPTIONS, createEmptyProjectDraft } from "@scalelab/application";
import { describe, expect, it } from "vitest";
import { defineChallenge, evaluateChallenge } from "./index";

const challenge = defineChallenge({
  id: "tiny",
  version: 1,
  title: { en: "Tiny", "pt-BR": "Pequeno" },
  story: { en: "Keep it fast.", "pt-BR": "Mantenha rápido." },
  scenario: createEmptyProjectDraft("x"),
  objectives: {
    kind: "all",
    id: "goal",
    name: "Goal",
    parts: [
      { kind: "objective", id: "p95", name: "p95", metric: "latency-p95-ms", target: 300 },
      { kind: "objective", id: "errors", name: "errors", metric: "error-ratio", target: 0.01 },
    ],
  },
  budget: { limit: 100, currency: "USD" },
  costSettings: { catalogId: "generic", region: null, assumptions: DEFAULT_COST_ASSUMPTIONS },
  hints: [],
});

const run = (overrides: Partial<Parameters<typeof evaluateChallenge>[1]> = {}) => ({
  arrivedRequests: 1000,
  successfulRequests: 1000,
  meanLatencyMs: 80,
  p95LatencyMs: 200,
  p99LatencyMs: 400,
  percentiles: "measured" as const,
  maxUtilization: 0.6,
  ...overrides,
});
const cost = (period: number, currency = "USD") => ({
  period,
  currency,
  perMillionSuccessfulRequests: 1,
});

describe("challenge evaluation", () => {
  it("passes when every objective and the budget are met", () => {
    const result = evaluateChallenge(challenge, run(), cost(80));
    expect(result.verdict).toBe("passed");
    expect(result.objectives.status).toBe("met");
    expect(result.budget).toEqual({ status: "met", limit: 100, currency: "USD", spent: 80 });
  });

  it("counts the budget as met when the cost is exactly the limit", () => {
    expect(evaluateChallenge(challenge, run(), cost(100)).budget.status).toBe("met");
  });

  it("fails on a latency above the target, however cheap it is", () => {
    const result = evaluateChallenge(challenge, run({ p95LatencyMs: 301 }), cost(1));
    expect(result.verdict).toBe("failed");
    expect(result.objectives.parts?.find((part) => part.id === "p95")?.status).toBe("violated");
  });

  it("fails on errors above the target", () => {
    const result = evaluateChallenge(challenge, run({ successfulRequests: 900 }), cost(1));
    expect(result.verdict).toBe("failed");
    expect(result.objectives.parts?.find((part) => part.id === "errors")?.status).toBe("violated");
  });

  it("fails over budget, however fast it is", () => {
    const result = evaluateChallenge(challenge, run(), cost(100.01));
    expect(result.verdict).toBe("failed");
    expect(result.budget.status).toBe("violated");
  });

  it("does not pass when the percentile was not measured: silence is not compliance", () => {
    const result = evaluateChallenge(
      challenge,
      run({ p95LatencyMs: null, percentiles: "unavailable" }),
      cost(10),
    );
    expect(result.verdict).toBe("unknown");
    expect(result.objectives.parts?.find((part) => part.id === "p95")?.status).toBe("unknown");
  });

  it("does not pass when nothing was priced, or the price is in another currency", () => {
    expect(evaluateChallenge(challenge, run(), null).verdict).toBe("unknown");
    const other = evaluateChallenge(challenge, run(), cost(1, "EUR"));
    expect(other.verdict).toBe("unknown");
    expect(other.budget.spent).toBeNull();
  });

  it("fails rather than staying open when something is violated and something is unknown", () => {
    const result = evaluateChallenge(challenge, run({ p95LatencyMs: 900 }), null);
    expect(result.verdict).toBe("failed");
  });

  it("gives the same verdict for the same run", () => {
    expect(evaluateChallenge(challenge, run(), cost(5))).toEqual(
      evaluateChallenge(challenge, run(), cost(5)),
    );
  });
});
