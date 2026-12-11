import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { planModes } from "./mode-planner";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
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
const link = (id: string, sourceNodeId: string, targetNodeId: string) => ({
  id,
  sourceNodeId,
  targetNodeId,
  connection,
});

/** client → lb → api → db and api → cache, with a database that is the one that heats up. */
function architecture(ratePerSecond: number, dbCores = 4, hosted = false): SimulationInput {
  const step = (nodeId: string, cpuTimeMs: number) => ({
    nodeId: nodeId as never,
    cpuTimeMs,
    diskIops: 0,
    connectionHoldTimeMs: 0,
  });
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      { ...base, id: "lb", kind: "load-balancer", strategy: "round-robin" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 4,
        coresPerReplica: 8,
        maxConcurrencyPerReplica: 1000,
        maxQueueLengthPerReplica: 1000,
      },
      {
        ...base,
        id: "db",
        hostId: hosted ? "box" : null,
        kind: "sql-database",
        maxConnections: 500,
        cpuCores: dbCores,
        diskIops: 100_000,
        storageBytes: 1e12,
      },
      {
        ...base,
        id: "other",
        hostId: hosted ? "box" : null,
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 4,
        maxConcurrencyPerReplica: 100,
        maxQueueLengthPerReplica: 100,
      },
      ...(hosted
        ? [
            {
              ...base,
              id: "box",
              kind: "physical-server" as const,
              cpuCores: 64,
              memoryBytes: 1e12,
              diskCapacityBytes: 1e12,
              diskIops: 1e6,
              networkBandwidthBitsPerSecond: 1e12,
            },
          ]
        : []),
      {
        ...base,
        id: "far",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 4,
        maxConcurrencyPerReplica: 100,
        maxQueueLengthPerReplica: 100,
      },
    ],
    edges: [
      link("e1", "client", "lb"),
      link("e2", "lb", "api"),
      link("e3", "api", "db"),
      link("e4", "api", "other"),
    ],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 5000,
        steps: [step("api", 1), step("db", 4), step("other", 0.5)],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: ratePerSecond },
      durationMs: 10_000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

describe("planModes", () => {
  it("runs everything as fluid when nothing is busy", () => {
    const plan = planModes(architecture(100));

    expect([...plan.modes.values()].every((mode) => mode === "fluid")).toBe(true);
    expect(plan.reasons.size).toBe(0);
  });

  it("puts a node at or above the threshold at the peak in discrete mode, and its neighbors with it", () => {
    // 4 cores of database at 4 ms per request: 800 per second is 80% busy.
    const plan = planModes(architecture(800));

    expect(plan.reasons.get("db")).toBe("busy");
    expect(plan.reasons.get("api")).toBe("next-to-busy");
    expect(plan.modes.get("lb")).toBe("fluid");
    expect(plan.modes.get("far")).toBe("fluid");
    expect(plan.modes.get("client")).toBe("fluid");
  });

  it("follows the threshold", () => {
    const hot = architecture(800);

    expect(planModes(hot, 0.9).reasons.has("db")).toBe(false);
    expect(planModes(hot, 0.5).reasons.has("db")).toBe(true);
    expect(planModes(hot).utilizationAtPeak.get("db")).toBeCloseTo(0.8, 6);
  });

  it("judges the peak of the workload, not the average", () => {
    const spike: SimulationInput = {
      ...architecture(100),
      workload: {
        ...architecture(100).workload,
        profile: {
          kind: "spike",
          baseRequestsPerSecond: 100,
          peakRequestsPerSecond: 900,
          spikeStartMs: 4000,
          spikeDurationMs: 1000,
        },
      },
    };

    expect(planModes(spike).reasons.get("db")).toBe("busy");
  });

  it("treats a saturated node as busy", () => {
    expect(planModes(architecture(2000)).reasons.get("db")).toBe("busy");
  });

  it("keeps the nodes of one server in one mode", () => {
    const plan = planModes(architecture(800, 4, true));

    expect(plan.reasons.get("db")).toBe("busy");
    expect(plan.modes.get("box")).toBe("discrete");
    expect(plan.modes.get("other")).toBe("discrete");
  });

  it("is a function of the input", () => {
    expect(planModes(architecture(800))).toEqual(planModes(architecture(800)));
  });
});
