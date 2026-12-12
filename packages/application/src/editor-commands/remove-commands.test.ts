import { describe, expect, it } from "vitest";
import { projectDraftSchema, type ProjectDraft } from "../project-draft";
import {
  calculateNodeRemovalImpact,
  createRemoveEdgesCommand,
  createRemoveNodesCommand,
  createRemoveRequestClassCommand,
} from "./remove-commands";

const node = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  componentType: "x",
  name: id,
  config: {},
  ...extra,
});
const edge = (id: string, source: string, target: string) => ({
  id,
  sourceNodeId: source,
  sourcePortId: "p",
  targetNodeId: target,
  targetPortId: "p",
});

const draft: ProjectDraft = projectDraftSchema.parse({
  name: "T",
  architecture: {
    name: "T",
    nodes: [node("host"), node("a", { hostId: "host" }), node("b"), node("c")],
    edges: [edge("e1", "a", "b"), edge("e2", "b", "c"), edge("e3", "a", "c")],
  },
  requestClasses: [
    {
      id: "r1",
      name: "R1",
      clientTimeoutMs: 1,
      steps: [
        { nodeId: "a", cpuTimeMs: 1 },
        { nodeId: "b", cpuTimeMs: 1 },
      ],
    },
    { id: "r2", name: "R2", clientTimeoutMs: 1, steps: [{ nodeId: "c", cpuTimeMs: 1 }] },
  ],
  workload: {
    profile: { kind: "constant", requestsPerSecond: 1 },
    durationMs: 10,
    classMix: [
      { requestClassId: "r1", weight: 1 },
      { requestClassId: "r2", weight: 1 },
    ],
    arrivalModel: "poisson",
  },
  seed: 1,
  interventions: [
    { id: "i1", atVirtualTimeMs: 1, action: { kind: "fail-node", nodeId: "b" } },
    { id: "i2", atVirtualTimeMs: 2, action: { kind: "fail-node", nodeId: "c" } },
  ],
  layout: {
    nodePositions: {
      host: { x: 0, y: 0 },
      a: { x: 1, y: 1 },
      b: { x: 2, y: 2 },
      c: { x: 3, y: 3 },
    },
  },
});

describe("createRemoveNodesCommand", () => {
  it("removes the node with its connections, position, steps and interventions", () => {
    const result = createRemoveNodesCommand(["b"]).apply(draft);

    expect(result.architecture.nodes.map((n) => n.id)).toEqual(["host", "a", "c"]);
    expect(result.architecture.edges.map((e) => e.id)).toEqual(["e3"]);
    expect(Object.keys(result.layout.nodePositions)).toEqual(["host", "a", "c"]);
    expect(result.requestClasses[0]?.steps.map((step) => step.nodeId)).toEqual(["a"]);
    expect(result.interventions.map((intervention) => intervention.id)).toEqual(["i2"]);
  });

  it("drops a cache added during the run along with the node it stands in front of", () => {
    const withCache = {
      ...draft,
      interventions: [
        ...draft.interventions,
        {
          id: "i3" as never,
          atVirtualTimeMs: 3,
          action: {
            kind: "add-cache" as const,
            nodeId: "cache" as never,
            name: "Cache",
            afterNodeId: "a" as never,
            beforeNodeId: "c" as never,
            cpuTimeMs: 0.1,
            keyspaceSize: 10,
            zipfExponent: 1,
            itemSizeBytes: 1,
            memoryBytes: 10,
            ttlMs: null,
          },
        },
      ],
    };
    expect(
      createRemoveNodesCommand(["c"])
        .apply(withCache)
        .interventions.map((entry) => entry.id),
    ).toEqual(["i1"]);
    expect(
      createRemoveNodesCommand(["b"])
        .apply(withCache)
        .interventions.map((entry) => entry.id),
    ).toEqual(["i2", "i3"]);
  });

  it("keeps nodes nested in a removed host, now outside any host", () => {
    const result = createRemoveNodesCommand(["host"]).apply(draft);

    const nested = result.architecture.nodes.find((n) => n.id === "a");
    expect(nested && "hostId" in nested).toBe(false);
    expect(result.layout.nodePositions["a"]).toEqual({ x: 1, y: 1 });
  });

  it("returns the same draft when nothing matches", () => {
    expect(createRemoveNodesCommand(["ghost"]).apply(draft)).toBe(draft);
  });

  it("keeps the result consistent with the draft schema", () => {
    const result = createRemoveNodesCommand(["a", "b"]).apply(draft);

    expect(projectDraftSchema.safeParse(result).success).toBe(true);
  });
});

describe("calculateNodeRemovalImpact", () => {
  it("counts what would be removed along with the nodes", () => {
    expect(calculateNodeRemovalImpact(draft, ["b"])).toEqual({
      nodes: 1,
      connections: 2,
      requestSteps: 1,
      orphanedNestedNodes: 0,
    });
    expect(calculateNodeRemovalImpact(draft, ["host"]).orphanedNestedNodes).toBe(1);
  });
});

describe("createRemoveEdgesCommand", () => {
  it("removes only the given connections", () => {
    const result = createRemoveEdgesCommand(["e1", "e3"]).apply(draft);

    expect(result.architecture.edges.map((e) => e.id)).toEqual(["e2"]);
  });
});

describe("createRemoveRequestClassCommand", () => {
  it("removes the class and its share of the mix", () => {
    const result = createRemoveRequestClassCommand("r1").apply(draft);

    expect(result.requestClasses.map((c) => c.id)).toEqual(["r2"]);
    expect(result.workload?.classMix.map((share) => share.requestClassId)).toEqual(["r2"]);
  });
});
