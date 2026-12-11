import { describe, expect, it } from "vitest";
import type { SimulationInput } from "../contracts";
import { buildCallTree } from "./call-tree";
import { GraphIndex } from "./graph-index";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const connection = (latencyMs: number, propagateDeadline = false) =>
  ({
    protocol: "http",
    latencyMs,
    timeoutMs: null,
    maxRetries: 0,
    retryBackoff: "none",
    retryBackoffBaseMs: 0,
    retryJitterRatio: 0,
    propagateDeadline,
  }) as const;

const nodes: SimulationInput["nodes"] = [
  { ...base, id: "client", kind: "traffic-generator" },
  { ...base, id: "lb", kind: "load-balancer", strategy: "round-robin" },
  {
    ...base,
    id: "api",
    kind: "application-server",
    replicas: 1,
    coresPerReplica: 1,
    maxConcurrencyPerReplica: 1,
    maxQueueLengthPerReplica: 0,
  },
  { ...base, id: "island", kind: "traffic-generator" },
];
const edges: SimulationInput["edges"] = [
  { id: "e1", sourceNodeId: "client", targetNodeId: "lb", connection: connection(3, true) },
  { id: "e2", sourceNodeId: "lb", targetNodeId: "api", connection: connection(4) },
];
const graph = new GraphIndex({ nodes, edges });

describe("GraphIndex.findRoute", () => {
  it("crosses load balancers, adds their latency and keeps the caller's connection", () => {
    const route = graph.findRoute("client", "api");

    expect(route?.loadBalancerIds).toEqual(["lb"]);
    expect(route?.latencyMs).toBe(7);
    expect(route?.connection.latencyMs).toBe(3);
    expect(route?.connection.propagateDeadline).toBe(true);
  });

  it("is null when nothing but load balancers separates the nodes", () => {
    expect(graph.findRoute("client", "island")).toBeNull();
    expect(graph.findRoute("api", "client")).toBeNull();
  });
});

describe("buildCallTree", () => {
  it("carries the connection of each call, and none when there is no route", () => {
    const tree = buildCallTree([{ nodeId: "api" }, { nodeId: "island" }], graph, ["client"]);

    expect(tree[0]).toMatchObject({ parentIndex: null, routeLatencyMs: 7 });
    expect(tree[0]?.connection?.propagateDeadline).toBe(true);
    expect(tree[1]).toMatchObject({ parentIndex: null, routeLatencyMs: 0, connection: null });
  });
});
