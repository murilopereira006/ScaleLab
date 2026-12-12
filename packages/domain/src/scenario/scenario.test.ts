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

const addCache = (id: string, at: number, overrides: Record<string, unknown> = {}) => ({
  id,
  atVirtualTimeMs: at,
  action: {
    kind: "add-cache",
    nodeId: "cache",
    name: "Cache",
    afterNodeId: "generator",
    beforeNodeId: "app",
    cpuTimeMs: 0.1,
    keyspaceSize: 1000,
    zipfExponent: 1,
    itemSizeBytes: 1000,
    memoryBytes: 100_000,
    ttlMs: null,
    ...overrides,
  },
});

describe("the add-cache intervention", () => {
  const parse = (interventions: unknown[]) =>
    scenarioSchema.safeParse(createScenarioInput({ interventions }));

  it("is accepted for a new cache between two nodes of the architecture", () => {
    expect(parse([addCache("c", 1000)]).success).toBe(true);
  });

  it("lets later interventions refer to the cache it creates", () => {
    const failCache = {
      id: "f",
      atVirtualTimeMs: 2000,
      action: { kind: "fail-node", nodeId: "cache" },
    };
    expect(parse([addCache("c", 1000), failCache]).success).toBe(true);
    expect(parse([failCache, addCache("c", 3000)]).success).toBe(false);
  });

  it.each([
    ["a node that already exists", { nodeId: "app" }],
    ["an unknown caller", { afterNodeId: "ghost" }],
    ["an unknown backend", { beforeNodeId: "ghost" }],
    ["the same node on both sides", { afterNodeId: "app" }],
    ["a cache with no memory", { memoryBytes: 0 }],
    ["a negative lookup cost", { cpuTimeMs: -1 }],
  ])("is refused for %s", (_name, overrides) => {
    expect(parse([addCache("c", 1000, overrides)]).success).toBe(false);
  });

  it("does not change how a scenario without it is read", () => {
    const old = scenarioSchema.parse(createScenarioInput({ interventions: [failAt("f", 100)] }));
    expect(old.interventions[0]?.action.kind).toBe("fail-node");
  });
});
