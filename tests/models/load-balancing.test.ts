import { analyzeArchitecture } from "@scalelab/analytical-engine";
import { runDiscreteEventSimulation } from "@scalelab/des-engine";
import { simulationInputSchema, type SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";

/**
 * Both engines split a balanced node into one station per replica and read the same settings from
 * the project: the weights on the connection from the balancer to the node. The analytical engine
 * treats what each replica receives as a Poisson stream (a random thinning), while the strategies
 * of the simulation deal the calls out in turn or by load, which is more regular. In the scenario
 * below the analytical rejection came out higher than the simulated one. That is an observation
 * about this scenario (3 replicas of 2 slots and a waiting room of 2, 400 requests per second,
 * Poisson arrivals, exponential service), not a bound that holds in general: other arrival
 * processes, service distributions or sizes can behave differently, and nothing here claims it.
 */
const SEEDS = [1, 2, 3, 4, 5] as const;
const WEIGHTS = [3, 2, 1];
type Strategy = "round-robin" | "least-connections" | "weighted";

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

function replicated(strategy: Strategy, seed: number, balanced = true): SimulationInput {
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      { ...base, id: "lb", kind: "load-balancer", strategy },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 3,
        coresPerReplica: 64,
        maxConcurrencyPerReplica: 2,
        maxQueueLengthPerReplica: 2,
      },
    ],
    edges: [
      { id: "e1", sourceNodeId: "client", targetNodeId: balanced ? "lb" : "api", connection },
      {
        id: "e2",
        sourceNodeId: "lb",
        targetNodeId: "api",
        connection: { ...connection, replicaWeights: WEIGHTS },
      },
    ],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 3_600_000,
        steps: [{ nodeId: "api" as never, cpuTimeMs: 10, diskIops: 0, connectionHoldTimeMs: 0 }],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 400 },
      durationMs: 200_000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed,
  };
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function measure(strategy: Strategy, balanced = true) {
  const runs = SEEDS.map((seed) =>
    runDiscreteEventSimulation(replicated(strategy, seed, balanced)),
  );
  return {
    rejection: mean(
      runs.map((run) => (run.classes[0]?.rejected ?? 0) / (run.classes[0]?.arrived ?? 1)),
    ),
    latencyMs: mean(runs.map((run) => run.classes[0]?.meanLatencyMs ?? 0)),
    shares: runs[0]?.nodes
      .find((node) => node.nodeId === "api")
      ?.replicas.map((replica) => replica.arrivals / (runs[0]?.classes[0]?.arrived ?? 1)),
  };
}

function analyze(strategy: Strategy, balanced = true) {
  const result = analyzeArchitecture(replicated(strategy, 1, balanced));
  const node = result.nodes.find((entry) => entry.nodeId === "api");
  if (node === undefined) {
    throw new Error("No node.");
  }
  return { rejection: node.rejectionProbability, latencyMs: result.classes[0]?.meanLatencyMs ?? 0 };
}

describe("load balancing strategies across engines", () => {
  for (const strategy of ["round-robin", "least-connections", "weighted"] as const) {
    it(`in the measured scenario, the formula rejects more than the simulation: ${strategy}`, () => {
      const simulated = measure(strategy);
      const analytic = analyze(strategy);

      expect(simulated.rejection).toBeLessThanOrEqual(analytic.rejection + 0.005);
      // Observed here, not a bound. The latency of the requests that get in is within 15%.
      expect(Math.abs(simulated.latencyMs - analytic.latencyMs)).toBeLessThan(
        0.15 * analytic.latencyMs,
      );
    });
  }

  it("gives each replica the share of the weights stored on the connection", () => {
    const shares = measure("weighted").shares ?? [];

    expect(shares[0]).toBeCloseTo(3 / 6, 2);
    expect(shares[1]).toBeCloseTo(2 / 6, 2);
    expect(shares[2]).toBeCloseTo(1 / 6, 2);
  });

  it("in this scenario, both engines reject more with unequal weights than with equal shares", () => {
    expect(analyze("weighted").rejection).toBeGreaterThan(analyze("round-robin").rejection);
    expect(measure("weighted").rejection).toBeGreaterThan(measure("round-robin").rejection);
  });

  it("in this scenario, both engines reject more when balancing replica by replica than with one shared pool", () => {
    expect(analyze("round-robin").rejection).toBeGreaterThan(
      analyze("round-robin", false).rejection,
    );
    expect(measure("round-robin").rejection).toBeGreaterThan(
      measure("round-robin", false).rejection,
    );
  });

  it("in this scenario, least connections rejects less than round robin in the simulation, and the formula does not tell them apart", () => {
    expect(measure("least-connections").rejection).toBeLessThan(measure("round-robin").rejection);
    expect(analyze("least-connections").rejection).toBeLessThanOrEqual(
      analyze("round-robin").rejection,
    );
  });
});

describe("one source of truth for the settings", () => {
  it("gives both engines the same weights from the same project, with no option", () => {
    const input = replicated("weighted", 1);
    const analytic = analyzeArchitecture(input).nodes.find((node) => node.nodeId === "api");
    const withOption = analyzeArchitecture(replicated("weighted", 1, true), {
      replicaWeights: { lb: WEIGHTS },
    }).nodes.find((node) => node.nodeId === "api");
    const shares = runDiscreteEventSimulation(input).nodes.find((node) => node.nodeId === "api");
    const total = shares?.replicas.reduce((sum, replica) => sum + replica.arrivals, 0) ?? 1;

    expect(analytic?.rejectionProbability).toBe(withOption?.rejectionProbability);
    expect((shares?.replicas[0]?.arrivals ?? 0) / total).toBeCloseTo(0.5, 2);
  });

  it("gives the same results after the project is saved and loaded", () => {
    const input = replicated("weighted", 3);
    const saved: unknown = JSON.parse(JSON.stringify(input));
    const reloaded = simulationInputSchema.parse(saved);

    expect(analyzeArchitecture(reloaded)).toEqual(analyzeArchitecture(input));
    expect(runDiscreteEventSimulation(reloaded)).toEqual(runDiscreteEventSimulation(input));
  });
});
