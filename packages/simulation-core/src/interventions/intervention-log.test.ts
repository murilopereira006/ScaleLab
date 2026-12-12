import type { Intervention } from "@scalelab/domain";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { SimulationInput } from "../contracts";
import {
  InterventionLog,
  applyArchitectureChanges,
  validateInterventions,
} from "./intervention-log";

const entry = (id: string, atVirtualTimeMs: number, action: Intervention["action"]): Intervention =>
  ({ id, atVirtualTimeMs, action }) as unknown as Intervention;
const fail = (id: string, at: number, nodeId = "api") =>
  entry(id, at, { kind: "fail-node", nodeId } as never);
const recover = (id: string, at: number, nodeId = "api") =>
  entry(id, at, { kind: "recover-node", nodeId } as never);
const scale = (id: string, at: number, replicas: number, nodeId = "api") =>
  entry(id, at, { kind: "scale-node-replicas", nodeId, replicas } as never);

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const input = {
  nodes: [
    { ...base, id: "client", kind: "traffic-generator" },
    {
      ...base,
      id: "api",
      kind: "application-server",
      replicas: 2,
      coresPerReplica: 1,
      maxConcurrencyPerReplica: 5,
      maxQueueLengthPerReplica: 5,
    },
  ],
} as unknown as SimulationInput;

describe("InterventionLog", () => {
  it("orders entries by virtual time and keeps the order of those at the same time", () => {
    const log = InterventionLog.from([
      fail("c", 300),
      fail("a", 100),
      recover("b", 100),
      fail("d", 100),
    ]);

    expect(log.entries.map((item) => item.id)).toEqual(["a", "b", "d", "c"]);
  });

  it("is never changed: adding an entry gives a new log", () => {
    const first = InterventionLog.from([fail("a", 100)]);
    const second = first.append(recover("b", 50));

    expect(first.size).toBe(1);
    expect(second.entries.map((item) => item.id)).toEqual(["b", "a"]);
    expect(InterventionLog.empty.size).toBe(0);
  });

  it("says which entries fall in a stretch of time, without repeating one at the edge", () => {
    const log = InterventionLog.from([fail("a", 100), recover("b", 200), fail("c", 300)]);

    expect(log.between(0, 100).map((item) => item.id)).toEqual(["a"]);
    expect(log.between(100, 250).map((item) => item.id)).toEqual(["b"]);
    expect(log.between(250, 1000).map((item) => item.id)).toEqual(["c"]);
    expect(log.upTo(200).map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("gives the same log for the same entries, whatever order they come in only where time allows", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 1000 }), { maxLength: 20 }), (times) => {
        const entries = times.map((time, index) => fail(`i${String(index)}`, time));
        const log = InterventionLog.from(entries);
        const ordered = log.entries.map((item) => item.atVirtualTimeMs);

        expect(ordered).toEqual([...ordered].sort((a, b) => a - b));
        expect(InterventionLog.from(entries).entries).toEqual(log.entries);
      }),
    );
  });
});

describe("validateInterventions", () => {
  it("accepts entries for nodes that exist", () => {
    expect(
      validateInterventions(input, InterventionLog.from([fail("a", 1), scale("b", 2, 4)])),
    ).toEqual([]);
  });

  it("reports an unknown node, a repeated id and a node that has no replicas", () => {
    const issues = validateInterventions(
      input,
      InterventionLog.from([fail("a", 1, "ghost"), fail("a", 2), scale("c", 3, 2, "client")]),
    );

    expect(issues.map((issue) => issue.code).sort()).toEqual([
      "DUPLICATE_INTERVENTION",
      "NODE_CANNOT_BE_SCALED",
      "UNKNOWN_INTERVENTION_NODE",
    ]);
  });
});

describe("applyArchitectureChanges", () => {
  it("changes the replicas that the log scaled up to the moment, and nothing else", () => {
    const log = InterventionLog.from([scale("a", 100, 4), scale("b", 300, 8), fail("c", 150)]);

    const nodeOf = (until: number) =>
      applyArchitectureChanges(input, log, until).nodes.find((node) => node.id === "api");

    expect(nodeOf(50)).toMatchObject({ replicas: 2 });
    expect(nodeOf(200)).toMatchObject({ replicas: 4 });
    expect(nodeOf(400)).toMatchObject({ replicas: 8 });
    expect(applyArchitectureChanges(input, log, 50)).toBe(input);
  });
});

describe("adding a cache", () => {
  const link = (id: string, from: string, to: string) => ({
    id,
    sourceNodeId: from,
    targetNodeId: to,
    connection: {
      protocol: "http",
      latencyMs: 1,
      timeoutMs: 500,
      maxRetries: 2,
      retryBackoff: "fixed",
      retryBackoffBaseMs: 10,
      retryJitterRatio: 0.1,
      propagateDeadline: true,
    },
  });
  const step = (nodeId: string, cpuTimeMs: number) => ({
    nodeId,
    cpuTimeMs,
    diskIops: 0,
    connectionHoldTimeMs: 0,
  });
  const stack = {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 1,
        maxConcurrencyPerReplica: 5,
        maxQueueLengthPerReplica: 5,
      },
      {
        ...base,
        id: "db",
        kind: "sql-database",
        maxConnections: 5,
        cpuCores: 1,
        diskIops: 100,
        storageBytes: 1e9,
      },
    ],
    edges: [link("e1", "client", "api"), link("e2", "api", "db")],
    requestClasses: [
      { id: "read", name: "Read", clientTimeoutMs: 1000, steps: [step("api", 1), step("db", 5)] },
      { id: "ping", name: "Ping", clientTimeoutMs: 1000, steps: [step("api", 1)] },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 10 },
      durationMs: 1000,
      classMix: [{ requestClassId: "read", weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
  } as unknown as SimulationInput;

  const addCache = (id: string, at: number, overrides: Record<string, unknown> = {}) =>
    entry(id, at, {
      kind: "add-cache",
      nodeId: "cache",
      name: "Cache",
      afterNodeId: "api",
      beforeNodeId: "db",
      cpuTimeMs: 0.1,
      keyspaceSize: 100,
      zipfExponent: 1,
      itemSizeBytes: 100,
      memoryBytes: 5000,
      ttlMs: null,
      ...overrides,
    } as never);

  it("puts a cache in front of the backend on every path that calls it, and nowhere else", () => {
    const log = InterventionLog.from([addCache("c", 100)]);
    const result = applyArchitectureChanges(stack, log, 100);

    expect(result.nodes.map((node) => node.id)).toEqual(["client", "api", "db", "cache"]);
    expect(result.nodes.at(-1)).toMatchObject({ kind: "cache", keyspaceSize: 100, ttlMs: null });
    expect(result.requestClasses[0]?.steps.map((item) => item.nodeId)).toEqual([
      "api",
      "cache",
      "db",
    ]);
    expect(result.requestClasses[0]?.steps[1]?.cpuTimeMs).toBe(0.1);
    expect(result.requestClasses[1]).toBe(stack.requestClasses[1]);
  });

  it("connects the caller to the cache with its own settings, without retries or a timeout", () => {
    const result = applyArchitectureChanges(stack, InterventionLog.from([addCache("c", 0)]), 10);
    const edge = result.edges.at(-1);

    expect(edge).toMatchObject({ sourceNodeId: "api", targetNodeId: "cache" });
    expect(edge?.connection).toMatchObject({ latencyMs: 1, timeoutMs: null, maxRetries: 0 });
    // The connection to the backend is the one it had.
    expect(result.edges.find((item) => item.id === "e2")).toBe(stack.edges[1]);
  });

  it("changes nothing before it is due, and never changes the input it was given", () => {
    const log = InterventionLog.from([addCache("c", 100)]);
    expect(applyArchitectureChanges(stack, log, 99)).toBe(stack);
    applyArchitectureChanges(stack, log, 500);
    expect(stack.nodes).toHaveLength(3);
    expect(stack.requestClasses[0]?.steps).toHaveLength(2);
  });

  it("goes together with scaling, in the order of the log", () => {
    const log = InterventionLog.from([addCache("c", 100), scale("s", 200, 4)]);
    const result = applyArchitectureChanges(stack, log, 300);
    expect(result.nodes.find((node) => node.id === "api")).toMatchObject({ replicas: 4 });
    expect(result.nodes.some((node) => node.id === "cache")).toBe(true);
  });

  it("is valid where there is a path, and the cache can be failed afterwards", () => {
    expect(validateInterventions(stack, InterventionLog.from([addCache("c", 100)]))).toEqual([]);
    expect(
      validateInterventions(
        stack,
        InterventionLog.from([addCache("c", 100), fail("f", 200, "cache")]),
      ),
    ).toEqual([]);
    expect(
      validateInterventions(
        stack,
        InterventionLog.from([fail("f", 50, "cache"), addCache("c", 100)]),
      ).map((issue) => issue.code),
    ).toEqual(["UNKNOWN_INTERVENTION_NODE"]);
  });

  it.each([
    ["a node that already exists", { nodeId: "db" }, "CACHE_ALREADY_EXISTS"],
    ["an unknown caller", { afterNodeId: "ghost" }, "UNKNOWN_INTERVENTION_NODE"],
    ["an unknown backend", { beforeNodeId: "ghost" }, "UNKNOWN_INTERVENTION_NODE"],
    [
      "a cache in front of a client",
      { afterNodeId: "api", beforeNodeId: "client" },
      "CACHE_NOT_SUPPORTED_HERE",
    ],
    [
      "a backend no path reaches from the caller",
      { afterNodeId: "client", beforeNodeId: "db" },
      "CACHE_HAS_NO_INSERTION_POINT",
    ],
  ])("refuses %s", (_name, overrides, code) => {
    const issues = validateInterventions(
      stack,
      InterventionLog.from([addCache("c", 100, overrides)]),
    );
    expect(issues.map((issue) => issue.code)).toEqual([code]);
  });

  it("refuses a second cache with the same id", () => {
    const issues = validateInterventions(
      stack,
      InterventionLog.from([addCache("a", 100), addCache("b", 200)]),
    );
    expect(issues.map((issue) => issue.code)).toEqual(["CACHE_ALREADY_EXISTS"]);
  });

  it("can put a second cache in front of the first one's backend only if a path still leads there", () => {
    const issues = validateInterventions(
      stack,
      InterventionLog.from([addCache("a", 100), addCache("b", 200, { nodeId: "cache-2" })]),
    );
    expect(issues).toEqual([]);
  });
});
