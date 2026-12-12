import { analyzeArchitecture } from "@scalelab/analytical-engine";
import {
  DIAGNOSIS_CAUSES,
  RECOMMENDATION_ACTIONS,
  diagnose,
  recommend,
  type DiagnosisContext,
  type NodeFacts,
} from "@scalelab/advisor";
import {
  createApplyGraphPatchCommand,
  mapGraphToSimulationInput,
  projectDraftSchema,
  validateProjectDraft,
  type ProjectDraft,
} from "@scalelab/application";
import { createMvpComponentRegistry } from "@scalelab/component-catalog";
import {
  HOURS_PER_MONTH,
  calculateRequestEfficiency,
  computeCost,
  findCatalog,
  mergeCosts,
  networkCost,
  onPremiseCost,
  parsePricingCatalog,
  queueCost,
  storageCost,
  totalOf,
  type PricingCatalog,
} from "@scalelab/cost-estimator";
import { runHybridSimulation } from "@scalelab/hybrid-engine";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

/**
 * The money and the advice: figures that can be checked by hand, and properties that must hold
 * for any input. A wrong price or a recommendation that makes things worse is a defect the
 * engines' own tests would never see.
 */
function catalogOf(id: string): PricingCatalog {
  const found = findCatalog(id);
  if (found === undefined) {
    throw new Error(`No catalog ${id}.`);
  }
  return found;
}
const aws = catalogOf("aws-us-east-1");
const generic = catalogOf("generic");
const homelab = catalogOf("homelab");

describe("a bill that can be added up by hand (AWS, us-east-1, one month)", () => {
  // Prices of the catalog: 0.04048 per core-hour, 0.004445 per GiB-hour, 0.08 per GiB-month of
  // storage, 0.005 per IOPS-month, 0.09 per GiB sent out, 0.40 per million queue requests.
  const hours = HOURS_PER_MONTH;

  it("is the sum of the compute, storage, network and queue of each component", () => {
    const api = computeCost(
      { componentId: "api", cores: 8, memoryGib: 32, hours },
      aws,
      "us-east-1",
    );
    const db = mergeCosts(
      computeCost({ componentId: "db", cores: 8, memoryGib: 32, hours }, aws, "us-east-1"),
      storageCost(
        { componentId: "db", storageGib: 200, provisionedIops: 5000, hours },
        aws,
        "us-east-1",
      ),
    );
    const out = networkCost({ componentId: "api", egressGib: 2500 }, aws, "us-east-1");
    const queue = queueCost({ componentId: "queue", messages: 10_000_000 }, aws, "us-east-1");

    const expectedApi = 8 * 730 * 0.04048 + 32 * 730 * 0.004445;
    const expectedDb = expectedApi + 200 * 0.08 + 5000 * 0.005;
    expect(totalOf(api)).toBeCloseTo(expectedApi, 9);
    expect(totalOf(db)).toBeCloseTo(expectedDb, 9);
    expect(totalOf(out)).toBeCloseTo(225, 9);
    // 10 million messages are 30 million billed requests at 0.40 per million.
    expect(totalOf(queue)).toBeCloseTo(12, 9);
    expect(totalOf(mergeCosts(api, db, out, queue))).toBeCloseTo(
      expectedApi + expectedDb + 225 + 12,
      9,
    );
  });

  it("charges the 1,000 GiB of a month at the price of a GiB-month, and not twice over two months", () => {
    const one = totalOf(
      storageCost(
        { componentId: "d", storageGib: 1000, provisionedIops: 0, hours: 730 },
        aws,
        "us-east-1",
      ),
    );
    const two = totalOf(
      storageCost(
        { componentId: "d", storageGib: 1000, provisionedIops: 0, hours: 1460 },
        aws,
        "us-east-1",
      ),
    );
    expect(one).toBeCloseTo(80, 9);
    expect(two).toBeCloseTo(160, 9);
  });

  it("is the cost of a machine of your own: its price over its life plus the electricity it draws", () => {
    const profile = homelab.onPremise;
    expect(profile).toBeDefined();
    const lifeHours = (profile?.hardware.lifetimeYears ?? 0) * 8760;
    const whole = onPremiseCost(
      {
        componentId: "m",
        cores: profile?.hardware.cores ?? 0,
        hours: lifeHours,
        averageUtilization: 1,
      },
      homelab,
      "home",
    );
    const amortization = whole.lines.find((line) => line.item === "hardware.amortization");
    // Over its whole life a whole machine has cost its price less what it is still worth.
    expect(amortization?.amount).toBeCloseTo(
      (profile?.hardware.purchasePrice ?? 0) - (profile?.hardware.residualValue ?? 0),
      6,
    );
    const power = whole.lines.find((line) => line.item === "power.kwh");
    expect(power?.quantity).toBeCloseTo(
      ((profile?.power.peakWatts ?? 0) * (profile?.power.pue ?? 1) * lifeHours) / 1000,
      6,
    );
  });
});

describe("properties of the cost models", () => {
  const usage = fc.record({
    cores: fc.double({ min: 0, max: 512, noNaN: true }),
    memoryGib: fc.double({ min: 0, max: 4096, noNaN: true }),
    hours: fc.double({ min: 0, max: 8760, noNaN: true }),
  });

  it("never gives a negative cost, and the total is the sum of the lines", () => {
    fc.assert(
      fc.property(usage, ({ cores, memoryGib, hours }) => {
        const result = computeCost(
          { componentId: "c", cores, memoryGib, hours },
          generic,
          "generic",
        );
        expect(result.lines.every((line) => line.amount >= 0 && line.quantity >= 0)).toBe(true);
        expect(totalOf(result)).toBeCloseTo(
          result.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0),
          6,
        );
      }),
    );
  });

  it("grows in proportion to the time and to the capacity kept", () => {
    fc.assert(
      fc.property(
        usage,
        fc.double({ min: 1, max: 20, noNaN: true }),
        ({ cores, memoryGib, hours }, factor) => {
          const base = totalOf(
            computeCost({ componentId: "c", cores, memoryGib, hours }, aws, "us-east-1"),
          );
          const longer = totalOf(
            computeCost(
              { componentId: "c", cores, memoryGib, hours: hours * factor },
              aws,
              "us-east-1",
            ),
          );
          const bigger = totalOf(
            computeCost(
              { componentId: "c", cores: cores * factor, memoryGib: memoryGib * factor, hours },
              aws,
              "us-east-1",
            ),
          );
          expect(longer).toBeCloseTo(base * factor, 4);
          expect(bigger).toBeCloseTo(base * factor, 4);
        },
      ),
    );
  });

  it("leaves out, and reports, what the catalog has no price for, instead of guessing", () => {
    const withoutMemory = parsePricingCatalog({
      ...generic,
      prices: generic.prices.filter((price) => price.resource !== "compute.memory-gib-hour"),
    });
    const result = computeCost(
      { componentId: "c", cores: 2, memoryGib: 8, hours: 10 },
      withoutMemory,
      "generic",
    );
    expect(result.missing).toEqual([
      { componentId: "c", resource: "compute.memory-gib-hour", region: "generic" },
    ]);
    expect(totalOf(result)).toBeCloseTo(2 * 10 * 0.04, 9);
  });

  it("costs more per success the more of the requests fail, for the same bill", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 1e6, noNaN: true }),
        fc.integer({ min: 100, max: 1_000_000 }),
        fc.double({ min: 0.05, max: 1, noNaN: true }),
        fc.double({ min: 0.05, max: 1, noNaN: true }),
        (bill, arrived, shareA, shareB) => {
          const lowShare = Math.min(shareA, shareB);
          const highShare = Math.max(shareA, shareB);
          const worse = calculateRequestEfficiency({
            totalCost: bill,
            arrivedRequests: arrived,
            successfulRequests: Math.floor(arrived * lowShare),
          });
          const better = calculateRequestEfficiency({
            totalCost: bill,
            arrivedRequests: arrived,
            successfulRequests: Math.floor(arrived * highShare),
          });
          if (worse.costPerSuccessfulRequest !== null && better.costPerSuccessfulRequest !== null) {
            expect(worse.costPerSuccessfulRequest).toBeGreaterThanOrEqual(
              better.costPerSuccessfulRequest - 1e-12,
            );
          }
        },
      ),
    );
  });
});

const node = (id: string, kind: string, overrides: Partial<NodeFacts> = {}): NodeFacts => ({
  id,
  name: id,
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
const quiet: DiagnosisContext = {
  nodes: [],
  databases: [],
  asyncPaths: [],
  edges: [],
  failedNodeIds: [],
  totalCost: null,
};

describe("every rule of the advisor", () => {
  const triggers: Record<(typeof DIAGNOSIS_CAUSES)[number], DiagnosisContext> = {
    "cpu-near-limit": {
      ...quiet,
      nodes: [
        node("a", "application-server", { resources: [{ resource: "cpu", utilization: 0.95 }] }),
      ],
    },
    "reads-overload-the-database": {
      ...quiet,
      nodes: [node("d", "sql-database", { resources: [{ resource: "cpu", utilization: 0.95 }] })],
      databases: [{ nodeId: "d", readShare: 0.9, connectionWaitMs: 0 }],
    },
    "connection-pool-exhausted": {
      ...quiet,
      nodes: [
        node("d", "sql-database", { resources: [{ resource: "connections", utilization: 0.97 }] }),
      ],
      databases: [{ nodeId: "d", readShare: 0, connectionWaitMs: 0 }],
    },
    "workers-cannot-keep-up": {
      ...quiet,
      asyncPaths: [
        {
          queueNodeId: "q",
          workerNodeId: "w",
          stable: false,
          publishedPerSecond: 50,
          capacityPerSecond: 20,
        },
      ],
    },
    "retries-amplify-overload": {
      ...quiet,
      nodes: [node("d", "sql-database", { utilization: 0.99 })],
      edges: [
        { id: "e", from: "a", to: "d", maxRetries: 3, retryBackoff: "none", retryJitterRatio: 0 },
      ],
    },
    "failure-has-no-redundancy": {
      ...quiet,
      nodes: [node("a", "application-server")],
      failedNodeIds: ["a"],
    },
    "paying-for-idle-capacity": {
      ...quiet,
      nodes: [node("a", "application-server", { utilization: 0.05, cost: 90 })],
      totalCost: 100,
    },
  };

  it.each(DIAGNOSIS_CAUSES.map((cause) => [cause] as const))(
    "finds %s, and only it, when it is there",
    (cause) => {
      const found = diagnose(triggers[cause]);
      expect(found.map((entry) => entry.cause)).toEqual([cause]);
      expect(found[0]?.evidence.length).toBeGreaterThan(0);
    },
  );

  it("finds nothing in a context that has none of them", () => {
    expect(diagnose(quiet)).toEqual([]);
  });

  it("knows a recommendation for every kind of finding it can make", () => {
    expect(new Set(DIAGNOSIS_CAUSES).size).toBe(7);
    expect(RECOMMENDATION_ACTIONS).toHaveLength(7);
  });
});

/** An application server that is too small for its load, in front of a database that reads a lot. */
function overloaded(rate: number): ProjectDraft {
  return projectDraftSchema.parse({
    name: "Overloaded",
    architecture: {
      name: "Overloaded",
      nodes: [
        { id: "clients", componentType: "traffic-generator", name: "Clients", config: {} },
        {
          id: "api",
          componentType: "application-server",
          name: "API",
          config: {
            replicas: 1,
            coresPerReplica: 2,
            maxConcurrencyPerReplica: 40,
            maxQueueLengthPerReplica: 20,
          },
        },
        {
          id: "db",
          componentType: "sql-database",
          name: "DB",
          config: { maxConnections: 50, cpuCores: 2, diskIops: 100_000, storageBytes: 1e10 },
        },
      ],
      edges: [
        {
          id: "e1",
          sourceNodeId: "clients",
          sourcePortId: "requests",
          targetNodeId: "api",
          targetPortId: "requests",
        },
        {
          id: "e2",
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
          { nodeId: "api", cpuTimeMs: 12 },
          { nodeId: "db", cpuTimeMs: 6, queryType: "point-read" },
        ],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: rate },
      durationMs: 20_000,
      classMix: [{ requestClassId: "read", weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 3,
    interventions: [],
    layout: { nodePositions: {} },
  });
}

describe("what the recommendations do to a project", () => {
  const registry = createMvpComponentRegistry();
  const draft = overloaded(260);
  const defaultConfigOf = (type: string) => registry.get(type as never)?.defaultConfig;

  function advice(project: ProjectDraft) {
    const input = mapGraphToSimulationInput(project);
    const analysis = analyzeArchitecture(input);
    // The same facts the web builds for the advisor, from the analytical estimate.
    const context: DiagnosisContext = {
      nodes: input.nodes.map((entry) => {
        const metrics = analysis.nodes.find((candidate) => candidate.nodeId === entry.id);
        const worst = metrics?.resources.find((usage) => usage.resource === metrics.worstResource);
        return node(entry.id, entry.kind, {
          replicas: "replicas" in entry ? entry.replicas : null,
          arrivalRatePerSecond: metrics?.arrivalRatePerSecond ?? 0,
          utilization: worst?.utilization ?? 0,
          resources: (metrics?.resources ?? []).map((usage) => ({
            resource: usage.resource,
            utilization: usage.utilization,
          })),
          rejectionRatio: metrics?.rejectionProbability ?? 0,
        });
      }),
      databases: analysis.databases.map((database) => ({
        nodeId: database.nodeId,
        readShare: 1,
        connectionWaitMs: Number.isFinite(database.connectionWaitMs)
          ? database.connectionWaitMs
          : 1e9,
      })),
      asyncPaths: [],
      edges: [],
      failedNodeIds: [],
      totalCost: null,
    };
    return recommend(project, diagnose(context), { defaultConfigOf });
  }

  it("finds what is wrong with an overloaded project, and proposes changes", () => {
    const found = advice(draft);
    expect(found.map((entry) => entry.action)).toContain("add-replicas");
  });

  it("proposes patches that leave a project the editor and the engines accept", () => {
    for (const recommendation of advice(draft)) {
      const patched = createApplyGraphPatchCommand(recommendation.patch).apply(draft);
      expect(validateProjectDraft(patched, registry), recommendation.id).toEqual([]);
      expect(() => analyzeArchitecture(mapGraphToSimulationInput(patched))).not.toThrow();
    }
  });

  it("makes the overloaded project better when the replicas it proposes are added, with the same seed and load", () => {
    const addReplicas = advice(draft).find((entry) => entry.action === "add-replicas");
    expect(addReplicas).toBeDefined();
    const patched = createApplyGraphPatchCommand(
      addReplicas?.patch ?? { id: "", label: "", operations: [] },
    ).apply(draft);

    const before = runHybridSimulation(mapGraphToSimulationInput(draft));
    const after = runHybridSimulation(mapGraphToSimulationInput(patched));
    const answered = (result: typeof before) =>
      result.classes.reduce((sum, entry) => sum + entry.completed, 0) /
      result.classes.reduce((sum, entry) => sum + entry.requests, 0);

    expect(patched.seed).toBe(draft.seed);
    expect(patched.workload).toEqual(draft.workload);
    expect(answered(after)).toBeGreaterThan(answered(before));
    expect(after.classes[0]?.meanLatencyMs ?? Infinity).toBeLessThan(
      before.classes[0]?.meanLatencyMs ?? 0,
    );
  });

  it("takes load off the database when it proposes a cache in front of it", () => {
    const readHeavy = overloaded(150);
    const withCache = advice({
      ...readHeavy,
      architecture: {
        ...readHeavy.architecture,
        nodes: readHeavy.architecture.nodes.map((entry) =>
          entry.id === "db" ? { ...entry, config: { ...entry.config, cpuCores: 1 } } : entry,
        ),
      },
    }).find((entry) => entry.action === "add-cache");
    expect(withCache).toBeDefined();
    const small = {
      ...readHeavy,
      architecture: {
        ...readHeavy.architecture,
        nodes: readHeavy.architecture.nodes.map((entry) =>
          entry.id === "db" ? { ...entry, config: { ...entry.config, cpuCores: 1 } } : entry,
        ),
      },
    };
    const patched = createApplyGraphPatchCommand(
      withCache?.patch ?? { id: "", label: "", operations: [] },
    ).apply(small);
    const loadOf = (project: ProjectDraft) =>
      analyzeArchitecture(mapGraphToSimulationInput(project)).nodes.find(
        (entry) => entry.nodeId === "db",
      )?.arrivalRatePerSecond ?? 0;

    expect(loadOf(patched)).toBeLessThan(loadOf(small));
  });

  it("gives the same advice for the same project, every time", () => {
    expect(advice(draft)).toEqual(advice(draft));
  });
});
