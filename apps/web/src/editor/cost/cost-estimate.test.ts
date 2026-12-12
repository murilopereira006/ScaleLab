import { analyzeArchitecture } from "@scalelab/analytical-engine";
import { findCatalog } from "@scalelab/cost-estimator";
import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { DEFAULT_COST_ASSUMPTIONS as DEFAULT_ASSUMPTIONS } from "@scalelab/domain";
import { deriveFootprints } from "./cost-footprint";
import { defaultRegion, estimateCosts } from "./estimate-cost";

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
const GIB = 1024 ** 3;

const input = {
  nodes: [
    { ...base, id: "client", name: "Clients", kind: "traffic-generator" },
    {
      ...base,
      id: "api",
      name: "API",
      kind: "application-server",
      replicas: 2,
      coresPerReplica: 4,
      maxConcurrencyPerReplica: 100,
      maxQueueLengthPerReplica: 100,
    },
    {
      ...base,
      id: "db",
      name: "Database",
      kind: "sql-database",
      maxConnections: 50,
      cpuCores: 8,
      diskIops: 5000,
      storageBytes: 200 * GIB,
    },
    {
      ...base,
      id: "queue",
      name: "Queue",
      kind: "message-queue",
      maxMessages: 1000,
      retentionMs: 60_000,
    },
  ],
  edges: [link("e1", "client", "api"), link("e2", "api", "db")],
  requestClasses: [
    {
      id: "read" as never,
      name: "read",
      clientTimeoutMs: 1000,
      steps: [
        { nodeId: "api" as never, cpuTimeMs: 5, diskIops: 0, connectionHoldTimeMs: 0 },
        { nodeId: "db" as never, cpuTimeMs: 2, diskIops: 0, connectionHoldTimeMs: 0 },
      ],
    },
  ],
  workload: {
    profile: { kind: "constant", requestsPerSecond: 100 },
    durationMs: 60_000,
    classMix: [{ requestClassId: "read" as never, weight: 1 }],
    arrivalModel: "poisson",
  },
  seed: 1,
} as unknown as SimulationInput;

const modelsOf = (kind: string) =>
  ({
    "traffic-generator": ["none"],
    "application-server": ["compute", "network"],
    "sql-database": ["compute", "storage"],
    "message-queue": ["queue"],
  })[kind] ?? [];

const analysis = analyzeArchitecture(input);
const footprints = deriveFootprints(input, analysis, modelsOf);
const footprint = (id: string) => footprints.find((entry) => entry.componentId === id);
const apiFootprint = () => {
  const found = footprint("api");
  if (found === undefined) {
    throw new Error("No footprint for the API.");
  }
  return found;
};

describe("the footprint of the components", () => {
  it("keeps cores and memory for the replicas, and the disk and IOPS of the database", () => {
    expect(footprint("api")).toMatchObject({
      cores: 8,
      memoryGib: 8 * DEFAULT_ASSUMPTIONS.memoryGibPerCore,
    });
    expect(footprint("db")).toMatchObject({ cores: 8, storageGib: 200, provisionedIops: 5000 });
    expect(footprint("client")?.cores).toBe(0);
  });

  it("counts what leaves toward the clients, by the response size, for the whole period", () => {
    const requests = 100 * 3600 * DEFAULT_ASSUMPTIONS.hours;
    expect(footprint("api")?.egressGib).toBeCloseTo(
      (requests * DEFAULT_ASSUMPTIONS.bytesPerResponse) / GIB,
      6,
    );
    expect(footprint("db")?.egressGib).toBe(0);
  });

  it("follows the load profile for what flows through, and not for what is provisioned", () => {
    const quiet = {
      ...DEFAULT_ASSUMPTIONS,
      // Half the month at the peak, the other half at a tenth of it: 55% on average.
      loadProfile: [
        { shareOfPeriod: 0.5, loadFraction: 1 },
        { shareOfPeriod: 0.5, loadFraction: 0.1 },
      ],
    };
    const base = deriveFootprints(input, analysis, modelsOf).find((e) => e.componentId === "api");
    const profiled = deriveFootprints(input, analysis, modelsOf, quiet).find(
      (e) => e.componentId === "api",
    );
    expect(profiled?.egressGib).toBeCloseTo((base?.egressGib ?? 0) * 0.55, 9);
    expect(profiled?.cores).toBe(base?.cores);
    expect(profiled?.memoryGib).toBe(base?.memoryGib);
    expect(profiled?.averageUtilization).toBeCloseTo((base?.averageUtilization ?? 0) * 0.55, 9);
  });

  it("uses the assumptions it is given: memory per core, response size and included IOPS", () => {
    const custom = {
      ...DEFAULT_ASSUMPTIONS,
      memoryGibPerCore: 2,
      bytesPerResponse: 1024,
      includedIops: 3000,
    };
    expect(
      deriveFootprints(input, analysis, modelsOf, custom).find((e) => e.componentId === "api")
        ?.memoryGib,
    ).toBe(16);
    expect(
      deriveFootprints(input, analysis, modelsOf, custom).find((e) => e.componentId === "db")
        ?.provisionedIops,
    ).toBe(2000);
  });

  it("does not charge a component nested in a server for the cores the server has", () => {
    const hosted = {
      ...input,
      nodes: input.nodes.map((node) => (node.id === "api" ? { ...node, hostId: "host" } : node)),
    } as SimulationInput;
    expect(
      deriveFootprints(hosted, analysis, modelsOf).find((entry) => entry.componentId === "api")
        ?.cores,
    ).toBe(0);
  });

  it("has no traffic without an estimate", () => {
    const none = deriveFootprints(input, null, modelsOf);
    expect(none.every((entry) => entry.egressGib === 0 && entry.messages === 0)).toBe(true);
  });
});

describe("the cost of the architecture", () => {
  const catalog = findCatalog("generic");
  if (catalog === undefined) {
    throw new Error("No generic catalog.");
  }
  const estimate = estimateCosts(
    footprints,
    catalog,
    defaultRegion(catalog),
    DEFAULT_ASSUMPTIONS.hours,
  );

  it("adds the compute, storage and network of each component, by the prices of the catalog", () => {
    // API: 8 cores x 730 h x 0.04 and 32 GiB x 730 h x 0.005.
    const api = estimate.byComponent.find((entry) => entry.componentId === "api");
    const egress = (footprint("api")?.egressGib ?? 0) * 0.09;
    expect(api?.amount).toBeCloseTo(8 * 730 * 0.04 + 32 * 730 * 0.005 + egress, 6);
    // Database: 8 cores, 32 GiB, 200 GiB for a month, 5000 IOPS for a month.
    const db = estimate.byComponent.find((entry) => entry.componentId === "db");
    expect(db?.amount).toBeCloseTo(8 * 730 * 0.04 + 32 * 730 * 0.005 + 200 * 0.1 + 5000 * 0.005, 6);
    expect(estimate.total).toBeCloseTo(
      estimate.byComponent.reduce((sum, entry) => sum + entry.amount, 0),
      6,
    );
    expect(estimate.currency).toBe("USD");
  });

  it("is the same total whether it is added by component or by item, and is sorted largest first", () => {
    expect(estimate.byItem.reduce((sum, entry) => sum + entry.amount, 0)).toBeCloseTo(
      estimate.total,
      6,
    );
    const amounts = estimate.byComponent.map((entry) => entry.amount);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
  });

  it("charges nothing for the clients, and the queue by what reaches it", () => {
    expect(estimate.byComponent.some((entry) => entry.componentId === "client")).toBe(false);
    expect(estimate.result.lines.some((line) => line.componentId === "queue")).toBe(false);
  });

  it("uses the machine of your own in a homelab catalog, with its power, and no storage price", () => {
    const homelab = findCatalog("homelab");
    if (homelab === undefined) {
      throw new Error("No homelab catalog.");
    }
    const own = estimateCosts(
      footprints,
      homelab,
      defaultRegion(homelab),
      DEFAULT_ASSUMPTIONS.hours,
    );
    const items = new Set(own.result.lines.map((line) => line.item));

    expect(items.has("hardware.amortization")).toBe(true);
    expect(items.has("power.kwh")).toBe(true);
    expect(items.has("storage.gib-month")).toBe(false);
    // Egress has no price in the homelab catalog: it is reported, not guessed.
    expect(own.result.missing.some((entry) => entry.resource === "network.egress-gib")).toBe(true);
  });

  it("says nothing is charged for a model that does not apply, and none for the model none", () => {
    expect(
      estimateCosts([{ ...apiFootprint(), models: ["none"], cores: 4 }], catalog, "generic", 730)
        .total,
    ).toBe(0);
  });
});
