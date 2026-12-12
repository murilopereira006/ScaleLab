import { describe, expect, it } from "vitest";
import type { DiagnosisContext, EdgeFacts, NodeFacts } from "./context";
import { diagnose } from "./diagnose";

const node = (id: string, kind: string, overrides: Partial<NodeFacts> = {}): NodeFacts => ({
  id,
  name: id.toUpperCase(),
  kind,
  replicas: 1,
  hostId: null,
  arrivalRatePerSecond: 100,
  utilization: 0.3,
  resources: [],
  rejectionRatio: 0,
  cost: null,
  ...overrides,
});
const context = (overrides: Partial<DiagnosisContext> = {}): DiagnosisContext => ({
  nodes: [],
  databases: [],
  asyncPaths: [],
  edges: [],
  failedNodeIds: [],
  totalCost: null,
  ...overrides,
});
const edge = (overrides: Partial<EdgeFacts> = {}): EdgeFacts => ({
  id: "e",
  from: "api",
  to: "db",
  maxRetries: 3,
  retryBackoff: "none",
  retryJitterRatio: 0,
  ...overrides,
});
const rules = (value: DiagnosisContext) =>
  diagnose(value).map((found) => [found.rule, found.nodeId]);

describe("diagnosing an architecture", () => {
  it("finds nothing wrong with a healthy one", () => {
    expect(
      diagnose(
        context({
          nodes: [
            node("api", "application-server", {
              resources: [{ resource: "cpu", utilization: 0.4 }],
            }),
            node("db", "sql-database", { resources: [{ resource: "cpu", utilization: 0.3 }] }),
          ],
          databases: [{ nodeId: "db", readShare: 0.9, connectionWaitMs: 1 }],
        }),
      ),
    ).toEqual([]);
  });

  it("flags an application server whose cores are nearly used, critical once they cannot keep up", () => {
    const high = diagnose(
      context({
        nodes: [
          node("api", "application-server", {
            utilization: 0.85,
            resources: [{ resource: "cpu", utilization: 0.85 }],
          }),
        ],
      }),
    );
    expect(high).toHaveLength(1);
    expect(high[0]).toMatchObject({
      rule: "high-cpu",
      cause: "cpu-near-limit",
      severity: "warning",
      nodeId: "api",
    });
    expect(high[0]?.evidence.map((entry) => entry.metric)).toContain("cpu-utilization");

    const saturated = diagnose(
      context({
        nodes: [node("api", "worker", { resources: [{ resource: "cpu", utilization: 1.4 }] })],
      }),
    );
    expect(saturated[0]?.severity).toBe("critical");
  });

  it("does not flag the cores of what is not an application server or worker", () => {
    expect(
      rules(
        context({
          nodes: [
            node("db", "sql-database", { resources: [{ resource: "cpu", utilization: 0.99 }] }),
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("suggests a cache for a busy database that is mostly read, and only when there is none", () => {
    const busy = node("db", "sql-database", { resources: [{ resource: "cpu", utilization: 0.9 }] });
    const databases = [{ nodeId: "db", readShare: 0.8, connectionWaitMs: 0 }];

    expect(rules(context({ nodes: [busy], databases }))).toEqual([["read-heavy-database", "db"]]);
    expect(rules(context({ nodes: [busy, node("cache", "cache")], databases }))).toEqual([]);
    expect(
      rules(
        context({
          nodes: [busy],
          databases: [{ nodeId: "db", readShare: 0.3, connectionWaitMs: 0 }],
        }),
      ),
    ).toEqual([]);
  });

  it("flags a pool whose connections are nearly all taken, or that makes calls wait", () => {
    const db = node("db", "sql-database", {
      resources: [{ resource: "connections", utilization: 0.95 }],
    });
    expect(
      rules(
        context({ nodes: [db], databases: [{ nodeId: "db", readShare: 0, connectionWaitMs: 2 }] }),
      ),
    ).toEqual([["connection-pool", "db"]]);
    const waiting = node("db", "sql-database", {
      resources: [{ resource: "connections", utilization: 0.4 }],
    });
    expect(
      rules(
        context({
          nodes: [waiting],
          databases: [{ nodeId: "db", readShare: 0, connectionWaitMs: 50 }],
        }),
      ),
    ).toEqual([["connection-pool", "db"]]);
  });

  it("flags a queue whose workers cannot keep up, on the workers", () => {
    const found = diagnose(
      context({
        asyncPaths: [
          {
            queueNodeId: "q",
            workerNodeId: "w",
            stable: false,
            publishedPerSecond: 100,
            capacityPerSecond: 40,
          },
        ],
      }),
    );
    expect(found[0]).toMatchObject({ rule: "growing-queue", nodeId: "w", severity: "critical" });
    expect(
      diagnose(
        context({
          asyncPaths: [
            {
              queueNodeId: "q",
              workerNodeId: "w",
              stable: true,
              publishedPerSecond: 10,
              capacityPerSecond: 40,
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("flags retries with no growing wait into something overloaded, on the caller", () => {
    const overloaded = node("db", "sql-database", { utilization: 0.97 });
    expect(
      rules(context({ nodes: [node("api", "application-server"), overloaded], edges: [edge()] })),
    ).toEqual([["retry-storm", "api"]]);
    // With exponential backoff and jitter, or against a target with room, there is no storm.
    expect(
      rules(
        context({
          nodes: [overloaded],
          edges: [edge({ retryBackoff: "exponential", retryJitterRatio: 0.3 })],
        }),
      ),
    ).toEqual([]);
    expect(
      rules(
        context({ nodes: [node("db", "sql-database", { utilization: 0.5 })], edges: [edge()] }),
      ),
    ).toEqual([]);
    expect(rules(context({ nodes: [overloaded], edges: [edge({ maxRetries: 0 })] }))).toEqual([]);
  });

  it("flags a failure of a component with no second copy, and of the only host", () => {
    expect(
      rules(
        context({
          nodes: [node("api", "application-server", { replicas: 1 })],
          failedNodeIds: ["api"],
        }),
      ),
    ).toEqual([["single-point-of-failure", "api"]]);
    expect(
      rules(
        context({
          nodes: [node("api", "application-server", { replicas: 3 })],
          failedNodeIds: ["api"],
        }),
      ),
    ).toEqual([]);

    const host = node("host", "physical-server");
    const nested = node("api", "application-server", { hostId: "host" });
    expect(rules(context({ nodes: [host, nested], failedNodeIds: ["host"] }))).toEqual([
      ["single-point-of-failure", "host"],
    ]);
    expect(
      rules(
        context({
          nodes: [host, nested, node("host2", "physical-server")],
          failedNodeIds: ["host"],
        }),
      ),
    ).toEqual([]);
  });

  it("flags a component that is a big part of the cost and does little", () => {
    const found = diagnose(
      context({
        nodes: [
          node("db", "sql-database", { utilization: 0.05, cost: 600 }),
          node("api", "application-server", { utilization: 0.6, cost: 400 }),
        ],
        totalCost: 1000,
      }),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ rule: "idle-cost", nodeId: "db", severity: "info" });
    expect(found[0]?.evidence.find((entry) => entry.metric === "cost-share")?.value).toBeCloseTo(
      0.6,
      9,
    );
    expect(
      diagnose(context({ nodes: [node("db", "sql-database", { utilization: 0.05, cost: 600 })] })),
    ).toEqual([]);
  });

  it("lists the most serious first, and in a fixed order among equals", () => {
    const value = context({
      nodes: [
        node("b", "application-server", { resources: [{ resource: "cpu", utilization: 0.85 }] }),
        node("a", "application-server", { resources: [{ resource: "cpu", utilization: 0.85 }] }),
        node("c", "application-server", { resources: [{ resource: "cpu", utilization: 1.2 }] }),
      ],
    });
    expect(diagnose(value).map((found) => [found.nodeId, found.severity])).toEqual([
      ["c", "critical"],
      ["a", "warning"],
      ["b", "warning"],
    ]);
    expect(diagnose(value)).toEqual(diagnose(value));
  });
});
