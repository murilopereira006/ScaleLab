import {
  DEFAULT_COST_ASSUMPTIONS,
  ValidationError,
  createEmptyProjectDraft,
} from "@scalelab/application";
import { describe, expect, it } from "vitest";
import { ChallengeRegistry, defineChallenge, startChallenge, type ChallengeInput } from "./index";

const input = (id = "tiny"): ChallengeInput => ({
  id,
  version: 1,
  title: { en: "A tiny blog", "pt-BR": "Um blog pequeno" },
  story: { en: "Keep it fast.", "pt-BR": "Mantenha rápido." },
  scenario: { ...createEmptyProjectDraft("x"), seed: 5 },
  objectives: {
    kind: "all",
    id: "goal",
    name: "Goal",
    parts: [
      { kind: "objective", id: "p95", name: "p95", metric: "latency-p95-ms", target: 300 },
      { kind: "objective", id: "errors", name: "errors", metric: "error-ratio", target: 0.01 },
    ],
  },
  budget: { limit: 50, currency: "USD" },
  costSettings: {
    catalogId: "aws-us-east-1",
    region: "us-east-1",
    assumptions: DEFAULT_COST_ASSUMPTIONS,
  },
  hints: [{ en: "Look at the database.", "pt-BR": "Olhe o banco de dados." }],
});

describe("challenge model", () => {
  it("is a scenario, objectives and a budget, checked when it is defined", () => {
    expect(defineChallenge(input()).budget).toEqual({ limit: 50, currency: "USD" });
    expect(() => defineChallenge({ ...input(), budget: { limit: 0, currency: "USD" } })).toThrow();
    expect(() =>
      defineChallenge({ ...input(), budget: { limit: 5, currency: "dollars" } }),
    ).toThrow();
    expect(() => defineChallenge({ ...input(), id: "Not An Id" })).toThrow();
    expect(() =>
      defineChallenge({
        ...input(),
        objectives: { kind: "objective", id: "x", name: "x", metric: "availability", target: 2 },
      }),
    ).toThrow();
  });

  it("starts a project named in the language asked for, keeping its objectives and its prices", () => {
    const challenge = defineChallenge(input());
    const draft = startChallenge(challenge, "pt-BR");
    expect(draft.name).toBe("Um blog pequeno");
    expect(draft.seed).toBe(5);
    expect(draft.slos).toEqual([challenge.objectives]);
    expect(draft.costSettings).toEqual(challenge.costSettings);
    expect(draft.scenarios).toEqual([]);
  });

  it("is registered once", () => {
    const registry = new ChallengeRegistry();
    registry.register(defineChallenge(input("a")));
    registry.register(defineChallenge(input("b")));
    expect(registry.list().map((challenge) => challenge.id)).toEqual(["a", "b"]);
    expect(registry.get("b")?.id).toBe("b");
    expect(registry.get("c")).toBeUndefined();
    expect(() => {
      registry.register(defineChallenge(input("a")));
    }).toThrow(ValidationError);
  });
});
