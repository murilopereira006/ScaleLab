import { ValidationError } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { projectDraftSchema, type ProjectDraft } from "../project-draft";
import { createApplyGraphPatchCommand, validateGraphPatch, type GraphPatch } from "./graph-patch";

const draft: ProjectDraft = projectDraftSchema.parse({
  name: "P",
  architecture: {
    name: "P",
    nodes: [
      { id: "clients", componentType: "traffic-generator", name: "Clients", config: {} },
      { id: "api", componentType: "application-server", name: "API", config: { replicas: 2 } },
      { id: "db", componentType: "sql-database", name: "DB", config: { maxConnections: 10 } },
    ],
    edges: [
      {
        id: "e1",
        sourceNodeId: "api",
        sourcePortId: "queries",
        targetNodeId: "db",
        targetPortId: "queries",
      },
    ],
  },
  requestClasses: [
    {
      id: "read",
      name: "Read",
      clientTimeoutMs: 1000,
      steps: [
        { nodeId: "api", cpuTimeMs: 5 },
        { nodeId: "db", cpuTimeMs: 2 },
      ],
    },
  ],
  workload: {
    profile: { kind: "constant", requestsPerSecond: 10 },
    durationMs: 1000,
    classMix: [{ requestClassId: "read", weight: 1 }],
    arrivalModel: "poisson",
  },
  seed: 1,
  interventions: [],
  layout: { nodePositions: { api: { x: 100, y: 50 }, db: { x: 300, y: 50 } } },
});

const patch = (operations: GraphPatch["operations"]): GraphPatch => ({
  id: "p",
  label: "A patch",
  operations,
});

describe("a graph patch", () => {
  it("changes settings of a node and of a connection, keeping the rest", () => {
    const result = createApplyGraphPatchCommand(
      patch([
        { op: "update-node-config", nodeId: "api", config: { replicas: 5 } },
        { op: "update-edge-connection", edgeId: "e1", connection: { maxRetries: 2 } },
      ]),
    ).apply(draft);

    expect(result.architecture.nodes.find((node) => node.id === "api")?.config).toEqual({
      replicas: 5,
    });
    expect(result.architecture.edges[0]?.connection.maxRetries).toBe(2);
    expect(result.architecture.edges[0]?.connection.timeoutMs).toBe(
      draft.architecture.edges[0]?.connection.timeoutMs,
    );
    // The project it was applied to is not touched.
    expect(draft.architecture.nodes.find((node) => node.id === "api")?.config).toEqual({
      replicas: 2,
    });
  });

  it("adds a node near another, connects it and puts it in the path of a class", () => {
    const result = createApplyGraphPatchCommand(
      patch([
        {
          op: "add-node",
          nodeId: "cache-1",
          componentType: "cache",
          name: "Cache",
          config: { keyspaceSize: 10 },
          placeNear: "db",
        },
        {
          op: "add-edge",
          sourceNodeId: "api",
          sourcePortId: "cache-lookups",
          targetNodeId: "cache-1",
          targetPortId: "lookups",
          portKind: "cache",
        },
        {
          op: "insert-request-step",
          requestClassId: "read",
          atIndex: 1,
          step: { nodeId: "cache-1", cpuTimeMs: 0.1 },
        },
      ]),
    ).apply(draft);

    expect(result.architecture.nodes.map((node) => node.id)).toContain("cache-1");
    expect(result.layout.nodePositions["cache-1"]).toEqual({ x: 460, y: 210 });
    expect(result.architecture.edges).toHaveLength(2);
    expect(result.requestClasses[0]?.steps.map((step) => step.nodeId)).toEqual([
      "api",
      "cache-1",
      "db",
    ]);
  });

  it("is one step of the history: a command with the label of the patch", () => {
    const command = createApplyGraphPatchCommand(patch([]));
    expect(command.label).toBe("A patch");
  });

  it.each([
    [
      "a node that does not exist",
      [{ op: "update-node-config", nodeId: "ghost", config: {} }],
      "PATCH_UNKNOWN_NODE",
    ],
    [
      "a connection that does not exist",
      [{ op: "update-edge-connection", edgeId: "ghost", connection: {} }],
      "PATCH_UNKNOWN_EDGE",
    ],
    [
      "a node that already exists",
      [{ op: "add-node", nodeId: "db", componentType: "cache", name: "x", config: {} }],
      "PATCH_NODE_EXISTS",
    ],
    [
      "a class that does not exist",
      [
        {
          op: "insert-request-step",
          requestClassId: "ghost",
          atIndex: 0,
          step: { nodeId: "db", cpuTimeMs: 1 },
        },
      ],
      "PATCH_UNKNOWN_CLASS",
    ],
    [
      "a place beyond the path",
      [
        {
          op: "insert-request-step",
          requestClassId: "read",
          atIndex: 9,
          step: { nodeId: "db", cpuTimeMs: 1 },
        },
      ],
      "PATCH_BAD_STEP_INDEX",
    ],
  ] as const)("does not fit when it refers to %s", (_name, operations, code) => {
    const issues = validateGraphPatch(draft, patch(operations));
    expect(issues.map((issue) => issue.code)).toEqual([code]);
    expect(() =>
      createApplyGraphPatchCommand(patch(operations as GraphPatch["operations"])).apply(draft),
    ).toThrow(ValidationError);
  });

  it("lets an operation use a node that an earlier one added", () => {
    const issues = validateGraphPatch(
      draft,
      patch([
        { op: "add-node", nodeId: "n", componentType: "cache", name: "N", config: {} },
        {
          op: "insert-request-step",
          requestClassId: "read",
          atIndex: 0,
          step: { nodeId: "n", cpuTimeMs: 1 },
        },
      ]),
    );
    expect(issues).toEqual([]);
  });
});
