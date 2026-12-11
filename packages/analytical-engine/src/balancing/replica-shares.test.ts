import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { calculateReplicaShares } from "./replica-shares";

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

      expect(calculateReplicaShares(app(4), { nodes }, flow(["lb"]))).toEqual([
        0.25, 0.25, 0.25, 0.25,
      ]);
    }
  });

  it("follows the weights for the weighted strategy, counting a missing weight as 1", () => {
    const nodes = [app(3), balancer("weighted")];

    expect(
      calculateReplicaShares(app(3), { nodes }, flow(["lb"]), { replicaWeights: { lb: [2, 1] } }),
    ).toEqual([0.5, 0.25, 0.25]);
  });

  it("is null for a node with no balancer in front or a single replica", () => {
    const nodes = [app(4), balancer("round-robin")];

    expect(calculateReplicaShares(app(4), { nodes }, flow([]))).toBeNull();
    expect(calculateReplicaShares(app(1), { nodes }, flow(["lb"]))).toBeNull();
  });
});
