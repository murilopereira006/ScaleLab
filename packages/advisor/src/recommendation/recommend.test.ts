import {
  createApplyGraphPatchCommand,
  projectDraftSchema,
  type ProjectDraft,
} from "@scalelab/application";
import { describe, expect, it } from "vitest";
import type { Diagnosis } from "../diagnosis/diagnosis";
import { recommend } from "./recommend";

const edgeOf = (id: string, from: string, fromPort: string, to: string, toPort: string) => ({
  id,
  sourceNodeId: from,
  sourcePortId: fromPort,
  targetNodeId: to,
  targetPortId: toPort,
});

const draft: ProjectDraft = projectDraftSchema.parse({
  name: "P",
  architecture: {
    name: "P",
    nodes: [
      { id: "clients", componentType: "traffic-generator", name: "Clients", config: {} },
      {
        id: "api",
        componentType: "application-server",
        name: "API",
        config: {
          replicas: 2,
          coresPerReplica: 4,
          maxConcurrencyPerReplica: 50,
          maxQueueLengthPerReplica: 10,
        },
      },
      {
        id: "db",
        componentType: "sql-database",
        name: "DB",
        config: { maxConnections: 20, cpuCores: 8 },
      },
      {
        id: "jobs",
        componentType: "worker",
        name: "Jobs",
        config: { replicas: 2, coresPerReplica: 2, concurrencyPerReplica: 4 },
      },
    ],
    edges: [
      edgeOf("e-in", "clients", "requests", "api", "requests"),
      edgeOf("e-db", "api", "queries", "db", "queries"),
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
    {
      id: "ping",
      name: "Ping",
      clientTimeoutMs: 1000,
      steps: [{ nodeId: "api", cpuTimeMs: 1 }],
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
  layout: { nodePositions: {} },
});

const options = {
  defaultConfigOf: (type: string) => (type === "cache" ? { keyspaceSize: 100 } : undefined),
};
const diagnosis = (overrides: Partial<Diagnosis>): Diagnosis => ({
  rule: "x",
  cause: "x",
  severity: "warning",
  nodeId: "api",
  evidence: [],
  ...overrides,
});

describe("recommendations", () => {
  it("adds replicas to bring the cores down to the target utilization", () => {
    const [found] = recommend(
      draft,
      [
        diagnosis({
          rule: "high-cpu",
          cause: "cpu-near-limit",
          evidence: [{ metric: "cpu-utilization", value: 0.9, unit: "ratio" }],
        }),
      ],
      options,
    );
    // 2 replicas at 90% need ceil(2 x 0.9 / 0.6) = 3.
    expect(found).toMatchObject({
      action: "add-replicas",
      parameters: { from: 2, to: 3 },
      risk: "low",
      addedCores: 4,
    });
    expect(found?.patch.operations).toEqual([
      { op: "update-node-config", nodeId: "api", config: { replicas: 3 } },
    ]);
  });

  it("always adds at least one replica, even for a small excess", () => {
    const [found] = recommend(
      draft,
      [
        diagnosis({
          cause: "cpu-near-limit",
          evidence: [{ metric: "cpu-utilization", value: 0.61, unit: "ratio" }],
        }),
      ],
      options,
    );
    expect(found?.parameters["to"]).toBe(3);
  });

  it("puts a cache in front of the database on the paths that call it, as a patch the editor applies", () => {
    const [found] = recommend(
      draft,
      [
        diagnosis({
          rule: "read-heavy-database",
          cause: "reads-overload-the-database",
          nodeId: "db",
        }),
      ],
      options,
    );

    expect(found).toMatchObject({
      action: "add-cache",
      risk: "medium",
      riskReason: "cache-can-serve-stale-data",
    });
    const result = createApplyGraphPatchCommand(
      found?.patch ?? { id: "", label: "", operations: [] },
    ).apply(draft);
    expect(result.architecture.nodes.map((node) => node.componentType)).toContain("cache");
    expect(
      result.requestClasses.find((entry) => entry.id === "read")?.steps.map((step) => step.nodeId),
    ).toEqual(["api", "advisor-cache-1", "db"]);
    // The class that does not call the database is left alone.
    expect(result.requestClasses.find((entry) => entry.id === "ping")?.steps).toHaveLength(1);
    expect(
      result.architecture.edges.some(
        (edge) => edge.targetNodeId === "advisor-cache-1" && edge.sourcePortId === "cache-lookups",
      ),
    ).toBe(true);
  });

  it("proposes no cache when no application server calls the database", () => {
    const alone = { ...draft, architecture: { ...draft.architecture, edges: [] } };
    expect(
      recommend(
        alone,
        [diagnosis({ cause: "reads-overload-the-database", nodeId: "db" })],
        options,
      ),
    ).toEqual([]);
  });

  it("grows the connection pool by half", () => {
    const [found] = recommend(
      draft,
      [diagnosis({ cause: "connection-pool-exhausted", nodeId: "db" })],
      options,
    );
    expect(found?.patch.operations).toEqual([
      { op: "update-node-config", nodeId: "db", config: { maxConnections: 30 } },
    ]);
  });

  it("adds workers in proportion to what is published against what they can do", () => {
    const [found] = recommend(
      draft,
      [
        diagnosis({
          cause: "workers-cannot-keep-up",
          nodeId: "jobs",
          evidence: [
            { metric: "published-rate", value: 100, unit: "per-second" },
            { metric: "worker-capacity", value: 40, unit: "per-second" },
          ],
        }),
      ],
      options,
    );
    // 2 workers do 40 a second: 100 at 60% needs ceil(2 x 100 / (40 x 0.6)) = 9.
    expect(found?.parameters).toEqual({ from: 2, to: 9 });
  });

  it("gives retries an exponential backoff with jitter, keeping a wait that was longer", () => {
    const [found] = recommend(
      draft,
      [diagnosis({ cause: "retries-amplify-overload", edgeId: "e-db" })],
      options,
    );
    expect(found?.patch.operations[0]).toMatchObject({
      op: "update-edge-connection",
      edgeId: "e-db",
      connection: { retryBackoff: "exponential", retryJitterRatio: 0.3 },
    });
    expect(
      recommend(draft, [diagnosis({ cause: "retries-amplify-overload", edgeId: "gone" })], options),
    ).toEqual([]);
  });

  it("adds a second replica to what has one, and has nothing to add to what has two", () => {
    const single = {
      ...draft,
      architecture: {
        ...draft.architecture,
        nodes: draft.architecture.nodes.map((node) =>
          node.id === "api" ? { ...node, config: { ...node.config, replicas: 1 } } : node,
        ),
      },
    };
    expect(
      recommend(single, [diagnosis({ cause: "failure-has-no-redundancy" })], options)[0]
        ?.parameters,
    ).toEqual({ from: 1, to: 2 });
    expect(recommend(draft, [diagnosis({ cause: "failure-has-no-redundancy" })], options)).toEqual(
      [],
    );
  });

  it("takes replicas away from what is idle, but never down to none, and only when it helps", () => {
    const idle = (utilization: number) =>
      recommend(
        draft,
        [
          diagnosis({
            cause: "paying-for-idle-capacity",
            evidence: [{ metric: "utilization", value: utilization, unit: "ratio" }],
          }),
        ],
        options,
      );

    expect(idle(0.05)[0]).toMatchObject({
      parameters: { from: 2, to: 1 },
      risk: "medium",
      addedCores: -4,
    });
    expect(idle(0.5)).toEqual([]);
  });

  it("answers the same way every time", () => {
    const input = [diagnosis({ cause: "connection-pool-exhausted", nodeId: "db" })];
    expect(recommend(draft, input, options)).toEqual(recommend(draft, input, options));
  });
});
