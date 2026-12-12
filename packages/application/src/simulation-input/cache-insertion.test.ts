import { ValidationError } from "@scalelab/domain";
import {
  InterventionLog,
  applyArchitectureChanges,
  type SimulationInput,
} from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import {
  createAddCacheIntervention,
  freeCacheNodeId,
  listCacheInsertionPoints,
  type NewCacheSettings,
} from "./cache-insertion";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const connection = {
  protocol: "http",
  latencyMs: 1,
  timeoutMs: null,
  maxRetries: 0,
  retryBackoff: "none",
  retryBackoffBaseMs: 0,
  retryJitterRatio: 0,
  propagateDeadline: false,
} as const;
const link = (id: string, from: string, to: string) => ({
  id,
  sourceNodeId: from,
  targetNodeId: to,
  connection,
});
const step = (nodeId: string, cpuTimeMs: number) => ({
  nodeId: nodeId as never,
  cpuTimeMs,
  diskIops: 0,
  connectionHoldTimeMs: 0,
});

const input = {
  nodes: [
    { ...base, id: "client", kind: "traffic-generator" },
    {
      ...base,
      id: "api",
      kind: "application-server",
      replicas: 1,
      coresPerReplica: 2,
      maxConcurrencyPerReplica: 10,
      maxQueueLengthPerReplica: 10,
    },
    {
      ...base,
      id: "db",
      kind: "sql-database",
      maxConnections: 10,
      cpuCores: 2,
      diskIops: 1000,
      storageBytes: 1e9,
    },
  ],
  edges: [link("e1", "client", "api"), link("e2", "api", "db")],
  requestClasses: [
    {
      id: "read" as never,
      name: "read",
      clientTimeoutMs: 1000,
      steps: [step("api", 1), step("db", 5)],
    },
  ],
  workload: {
    profile: { kind: "constant", requestsPerSecond: 10 },
    durationMs: 1000,
    classMix: [{ requestClassId: "read" as never, weight: 1 }],
    arrivalModel: "poisson",
  },
  seed: 1,
} as unknown as SimulationInput;

const settings: NewCacheSettings = {
  name: "Cache",
  cpuTimeMs: 0.1,
  keyspaceSize: 1000,
  zipfExponent: 1,
  itemSizeBytes: 1000,
  memoryBytes: 100_000,
  ttlMs: null,
};

describe("where a cache can be added", () => {
  it("lists the calls of the request classes that a cache can stand in", () => {
    expect(listCacheInsertionPoints(input, settings)).toEqual([
      { afterNodeId: "api", beforeNodeId: "db" },
    ]);
  });

  it("offers nothing when no request class calls anything behind the server", () => {
    const noBackend = {
      ...input,
      requestClasses: [{ ...input.requestClasses[0], steps: [step("api", 1)] }],
    } as unknown as SimulationInput;
    expect(listCacheInsertionPoints(noBackend, settings)).toEqual([]);
  });

  it("finds a free identifier, skipping the ones in use", () => {
    expect(freeCacheNodeId(input)).toBe("live-cache-1");
    const taken = {
      nodes: [{ ...base, id: "live-cache-1", kind: "traffic-generator" }],
    } as unknown as SimulationInput;
    expect(freeCacheNodeId(taken)).toBe("live-cache-2");
  });
});

describe("the intervention that adds a cache", () => {
  const point = { afterNodeId: "api", beforeNodeId: "db" };

  it("is a valid intervention of the log, which the run applies", () => {
    const intervention = createAddCacheIntervention(input, {
      id: "i1",
      atVirtualTimeMs: 250,
      point,
      settings,
    });

    expect(intervention.action).toMatchObject({
      kind: "add-cache",
      nodeId: "live-cache-1",
      afterNodeId: "api",
      beforeNodeId: "db",
      keyspaceSize: 1000,
    });
    const changed = applyArchitectureChanges(input, InterventionLog.from([intervention]), 250);
    expect(changed.nodes.some((node) => node.id === "live-cache-1")).toBe(true);
  });

  it.each([
    ["a place with no path", { afterNodeId: "db", beforeNodeId: "api" }, settings],
    ["a node that is not there", { afterNodeId: "api", beforeNodeId: "ghost" }, settings],
    ["a cache with no memory", point, { ...settings, memoryBytes: 0 }],
    ["a cache with a negative lookup cost", point, { ...settings, cpuTimeMs: -1 }],
    ["a cache with an empty keyspace", point, { ...settings, keyspaceSize: 0 }],
  ])("explains why it cannot be added for %s", (_name, where, what) => {
    expect(() =>
      createAddCacheIntervention(input, {
        id: "i",
        atVirtualTimeMs: 0,
        point: where,
        settings: what,
      }),
    ).toThrow(ValidationError);
  });
});
