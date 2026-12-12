import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { calculateReplicaShares, createReplicaShareCalculator } from "./replica-shares";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const app = (replicas: number): SimulationInput["nodes"][number] => ({
  ...base,
  id: "api",
  kind: "application-server",
  replicas,
  coresPerReplica: 1,
  maxConcurrencyPerReplica: 1,
  maxQueueLengthPerReplica: 0,
});
const balancer = (strategy: "round-robin" | "least-connections" | "weighted") =>
  ({ ...base, id: "lb", kind: "load-balancer", strategy }) as const;
const connection = {
  protocol: "http",
  latencyMs: 0,
  timeoutMs: null,
  maxRetries: 0,
  retryBackoff: "none",
  retryBackoffBaseMs: 0,
  retryJitterRatio: 0,
  propagateDeadline: false,
} as const;
const flow = (loadBalancerIds: string[]) => [
  {
    steps: [{ nodeId: "api" }],
    tree: [
      {
        index: 0,
        nodeId: "api",
        parentIndex: null,
        isAsynchronous: false,
        routeLatencyMs: 0,
        loadBalancerIds,
        connection,
      },
    ],
  },
];

describe("calculateReplicaShares", () => {
  it("spreads the calls evenly for round robin and least connections", () => {
    for (const strategy of ["round-robin", "least-connections"] as const) {
      const nodes = [app(4), balancer(strategy)];

      expect(calculateReplicaShares(app(4), { nodes, edges: [] }, flow(["lb"]))).toEqual([
        0.25, 0.25, 0.25, 0.25,
      ]);
    }
  });

  it("follows the weights for the weighted strategy, counting a missing weight as 1", () => {
    const nodes = [app(3), balancer("weighted")];

    expect(
      calculateReplicaShares(app(3), { nodes, edges: [] }, flow(["lb"]), {
        replicaWeights: { lb: [2, 1] },
      }),
    ).toEqual([0.5, 0.25, 0.25]);
  });

  it("is null for a node with no balancer in front or a single replica", () => {
    const nodes = [app(4), balancer("round-robin")];

    expect(calculateReplicaShares(app(4), { nodes, edges: [] }, flow([]))).toBeNull();
    expect(calculateReplicaShares(app(1), { nodes, edges: [] }, flow(["lb"]))).toBeNull();
  });
});

describe("weights stored on the connection", () => {
  const nodes = [app(3), balancer("weighted")];
  const edge = (replicaWeights: readonly number[]) => ({
    id: "e",
    sourceNodeId: "lb",
    targetNodeId: "api",
    connection: { ...connection, replicaWeights },
  });

  it("are the weights of the replicas, with no option given", () => {
    expect(
      calculateReplicaShares(app(3), { nodes, edges: [edge([2, 1, 1])] }, flow(["lb"])),
    ).toEqual([0.5, 0.25, 0.25]);
  });

  it("are overridden by the option", () => {
    expect(
      calculateReplicaShares(app(3), { nodes, edges: [edge([2, 1, 1])] }, flow(["lb"]), {
        replicaWeights: { lb: [1, 1, 2] },
      }),
    ).toEqual([0.25, 0.25, 0.5]);
  });

  it("are equal shares when empty, and ignored by strategies that do not use weights", () => {
    expect(calculateReplicaShares(app(2), { nodes, edges: [edge([])] }, flow(["lb"]))).toEqual([
      0.5, 0.5,
    ]);
    expect(
      calculateReplicaShares(
        app(2),
        { nodes: [app(2), balancer("round-robin")], edges: [edge([9, 1])] },
        flow(["lb"]),
      ),
    ).toEqual([0.5, 0.5]);
  });
});

describe("createReplicaShareCalculator", () => {
  it("gives for every node what calculateReplicaShares gives for it, in every case above", () => {
    const edge = {
      id: "e",
      sourceNodeId: "lb",
      targetNodeId: "api",
      connection: { ...connection, replicaWeights: [3, 1, 1] },
    };
    const cases = [
      { nodes: [app(4), balancer("round-robin")], edges: [], classes: flow(["lb"]) },
      { nodes: [app(4), balancer("round-robin")], edges: [], classes: flow([]) },
      { nodes: [app(1), balancer("round-robin")], edges: [], classes: flow(["lb"]) },
      { nodes: [app(3), balancer("weighted")], edges: [edge], classes: flow(["lb"]) },
      { nodes: [app(3), balancer("weighted")], edges: [], classes: flow(["lb"]) },
    ];
    for (const { nodes, edges, classes } of cases) {
      const calculate = createReplicaShareCalculator({ nodes, edges }, classes);
      for (const node of nodes) {
        expect(calculate(node)).toEqual(calculateReplicaShares(node, { nodes, edges }, classes));
      }
    }
  });

  it("answers for a long chain of balanced nodes without going through the steps again for each", () => {
    // 600 nodes, each behind the balancer: one pass over the steps, then a look-up for each.
    const size = 600;
    const nodes = [
      balancer("round-robin"),
      ...Array.from({ length: size }, (_, index) => ({ ...app(2), id: `api-${String(index)}` })),
    ];
    const tree = Array.from({ length: size }, (_, index) => ({
      index,
      nodeId: `api-${String(index)}`,
      parentIndex: index === 0 ? null : index - 1,
      isAsynchronous: false,
      routeLatencyMs: 0,
      loadBalancerIds: ["lb"],
      connection,
    }));
    const classes = [{ steps: tree.map((step) => ({ nodeId: step.nodeId })), tree }];

    const calculate = createReplicaShareCalculator({ nodes, edges: [] }, classes);
    const shares = nodes.map((node) => calculate(node));

    expect(shares.filter((entry) => entry !== null)).toHaveLength(size);
    expect(shares[1]).toEqual([0.5, 0.5]);
  });
});
