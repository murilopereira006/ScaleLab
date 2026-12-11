import { describe, expect, it } from "vitest";
import { MAX_SEED, scenarioSchema } from "./scenario";

function createScenarioInput(overrides: Record<string, unknown> = {}) {
  return {
    architecture: {
      name: "Monolith",
      nodes: [
        { id: "generator", componentType: "traffic-generator", name: "Clients", config: {} },
        { id: "app", componentType: "application-server", name: "API", config: {} },
      ],
      edges: [],
    },
    requestClasses: [
      { id: "read", name: "Read", clientTimeoutMs: 1000, steps: [{ nodeId: "app", cpuTimeMs: 5 }] },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 100 },
      durationMs: 60_000,
      classMix: [{ requestClassId: "read", weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 42,
    ...overrides,
  };
}

const failAt = (id: string, atVirtualTimeMs: number) => ({
  id,
  atVirtualTimeMs,
  action: { kind: "fail-node", nodeId: "app" },
});

describe("scenarioSchema", () => {
  it("parses a scenario and defaults to an empty intervention log", () => {
    const scenario = scenarioSchema.parse(createScenarioInput());

    expect(scenario.interventions).toEqual([]);
    expect(scenario.seed).toBe(42);
  });

  it.each([-1, 1.5, MAX_SEED + 1])("rejects the seed %s", (seed) => {
    expect(scenarioSchema.safeParse(createScenarioInput({ seed })).success).toBe(false);
  });

  it("accepts the boundary seeds", () => {
    expect(scenarioSchema.safeParse(createScenarioInput({ seed: 0 })).success).toBe(true);
    expect(scenarioSchema.safeParse(createScenarioInput({ seed: MAX_SEED })).success).toBe(true);
  });

  it("rejects a workload mix that references an unknown request class", () => {
    const input = createScenarioInput({
      workload: {
        profile: { kind: "constant", requestsPerSecond: 1 },
        durationMs: 1000,
        classMix: [{ requestClassId: "ghost", weight: 1 }],
        arrivalModel: "poisson",
      },
    });

    expect(scenarioSchema.safeParse(input).success).toBe(false);
  });

  it("rejects duplicate request class identifiers", () => {
    const requestClass = createScenarioInput().requestClasses[0];
    const input = createScenarioInput({ requestClasses: [requestClass, requestClass] });

    expect(scenarioSchema.safeParse(input).success).toBe(false);
  });
});

describe("scenarioSchema interventions", () => {
  it("accepts interventions ordered by virtual time", () => {
    const input = createScenarioInput({
      interventions: [failAt("first", 10_000), failAt("second", 20_000)],
    });

    expect(scenarioSchema.safeParse(input).success).toBe(true);
  });

  it("rejects interventions out of order", () => {
    const input = createScenarioInput({
      interventions: [failAt("first", 20_000), failAt("second", 10_000)],
    });

    expect(scenarioSchema.safeParse(input).success).toBe(false);
  });

  it("rejects an intervention after the workload ends", () => {
    const input = createScenarioInput({ interventions: [failAt("late", 61_000)] });

    expect(scenarioSchema.safeParse(input).success).toBe(false);
  });

  it("rejects an intervention targeting an unknown node", () => {
    const input = createScenarioInput({
      interventions: [
        { id: "ghost", atVirtualTimeMs: 1, action: { kind: "fail-node", nodeId: "nowhere" } },
      ],
    });

    expect(scenarioSchema.safeParse(input).success).toBe(false);
  });

  it("rejects duplicate intervention identifiers", () => {
    const input = createScenarioInput({ interventions: [failAt("same", 1), failAt("same", 2)] });

    expect(scenarioSchema.safeParse(input).success).toBe(false);
  });

  it("rejects scaling to zero replicas", () => {
    const input = createScenarioInput({
      interventions: [
        {
          id: "scale",
          atVirtualTimeMs: 1,
          action: { kind: "scale-node-replicas", nodeId: "app", replicas: 0 },
        },
      ],
    });

    expect(scenarioSchema.safeParse(input).success).toBe(false);
  });
});
