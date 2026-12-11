import { analyzeArchitecture } from "@scalelab/analytical-engine";
import { runDiscreteEventSimulation } from "@scalelab/des-engine";
import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";

/**
 * The discrete-event engine and the analytical engine share no code, so each can check the other.
 * Under the assumptions of the analytical model (Poisson arrivals, exponential service) the mean
 * of the simulation must converge to the formulas. Each case below is simulated with several
 * fixed seeds, so the comparison is a confidence interval and not a hope: the difference between
 * the mean of the runs and the formula may not exceed a few standard errors of that mean, plus a
 * small allowance for the empty-start transient. The seeds are fixed, so the outcome is repeatable.
 */
const SEEDS = [11, 23, 37, 41, 59, 61, 73, 89, 97, 101] as const;
/** Standard errors of the mean of the runs that the difference may span (about 99.99% two-sided). */
const STANDARD_ERRORS = 4;

interface ServerShape {
  readonly ratePerSecond: number;
  readonly serviceMs: number;
  /** Cores of the server: the number of servers of its CPU queue. */
  readonly cores: number;
  readonly slots: number;
  readonly waitingRoom: number;
  readonly durationMs: number;
}

const base = { name: "N", hostId: null, resourceLimits: {} } as const;

/** A client calling one application server: the system the queueing formulas describe. */
function singleServer(shape: ServerShape, seed: number): SimulationInput {
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "server",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: shape.cores,
        maxConcurrencyPerReplica: shape.slots,
        maxQueueLengthPerReplica: shape.waitingRoom,
      },
    ],
    edges: [
      {
        id: "edge",
        sourceNodeId: "client",
        targetNodeId: "server",
        connection: {
          protocol: "http",
          latencyMs: 0,
          timeoutMs: null,
          maxRetries: 0,
          retryBackoff: "none",
          retryBackoffBaseMs: 0,
          retryJitterRatio: 0,
          propagateDeadline: false,
        },
      },
    ],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 3_600_000,
        steps: [
          {
            nodeId: "server" as never,
            cpuTimeMs: shape.serviceMs,
            diskIops: 0,
            connectionHoldTimeMs: 0,
          },
        ],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: shape.ratePerSecond },
      durationMs: shape.durationMs,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed,
  };
}

function summarize(values: readonly number[]) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return { mean, standardError: Math.sqrt(variance / values.length) };
}

const measured = new Map<string, readonly ReturnType<typeof runOnce>[]>();

/** What the simulation measured across the seeds, as a mean and its standard error. */
function simulate(shape: ServerShape, pick: (result: ReturnType<typeof runOnce>) => number) {
  const key = JSON.stringify(shape);
  const runs = measured.get(key) ?? SEEDS.map((seed) => runOnce(shape, seed));
  measured.set(key, runs);
  return summarize(runs.map(pick));
}

function runOnce(shape: ServerShape, seed: number) {
  const result = runDiscreteEventSimulation(singleServer(shape, seed));
  const requestClass = result.classes[0];
  const node = result.nodes.find((entry) => entry.nodeId === "server");
  if (requestClass === undefined || node === undefined) {
    throw new Error("The result is incomplete.");
  }
  const usage = (resource: string) =>
    node.resources.find((entry) => entry.resource === resource)?.utilization ?? 0;
  return {
    meanLatencyMs: requestClass.meanLatencyMs,
    rejectionRatio: requestClass.rejected / requestClass.arrived,
    cpuUtilization: usage("cpu"),
    slotUtilization: usage("concurrency"),
    meanQueueLength: node.meanQueueLength,
  };
}

function expectConverged(
  simulated: { mean: number; standardError: number },
  expected: number,
  allowance: number,
): void {
  expect(Math.abs(simulated.mean - expected)).toBeLessThanOrEqual(
    STANDARD_ERRORS * simulated.standardError + allowance,
  );
}

function analyze(shape: ServerShape) {
  const result = analyzeArchitecture(singleServer(shape, 1));
  const requestClass = result.classes[0];
  const node = result.nodes.find((entry) => entry.nodeId === "server");
  if (requestClass === undefined || node === undefined) {
    throw new Error("The analytical result is incomplete.");
  }
  return { requestClass, node };
}

// 200 s of arrivals per run: tens of thousands of requests.
const LONG = 200_000;

describe("M/M/1: one core, requests that never wait for a slot", () => {
  for (const ratePerSecond of [50, 80]) {
    const shape: ServerShape = {
      ratePerSecond,
      serviceMs: 10,
      cores: 1,
      slots: 100_000,
      waitingRoom: 0,
      durationMs: LONG,
    };

    it(`matches the mean latency and the utilization at ${String(ratePerSecond)}% load`, () => {
      const { requestClass, node } = analyze(shape);
      const analyticUtilization =
        node.resources.find((usage) => usage.resource === "cpu")?.utilization ?? 0;

      // The empty start makes the first requests faster than the steady state: 0.5% allowance.
      expectConverged(
        simulate(shape, (run) => run.meanLatencyMs),
        requestClass.meanLatencyMs,
        0.005 * requestClass.meanLatencyMs,
      );
      expectConverged(
        simulate(shape, (run) => run.cpuUtilization),
        analyticUtilization,
        0.002,
      );
    });
  }
});

describe("M/M/c: several cores", () => {
  it("matches the mean latency of the Erlang C formulas", () => {
    const shape: ServerShape = {
      ratePerSecond: 320,
      serviceMs: 10,
      cores: 4,
      slots: 100_000,
      waitingRoom: 0,
      durationMs: LONG,
    };
    const { requestClass } = analyze(shape);

    expectConverged(
      simulate(shape, (run) => run.meanLatencyMs),
      requestClass.meanLatencyMs,
      0.005 * requestClass.meanLatencyMs,
    );
  });
});

describe("M/M/c/K: a limit on slots and on the waiting room", () => {
  // Plenty of cores, so only the slots limit the server: two slots and a waiting room of two.
  const shape: ServerShape = {
    ratePerSecond: 240,
    serviceMs: 10,
    cores: 64,
    slots: 2,
    waitingRoom: 2,
    durationMs: LONG,
  };

  it("turns away as many requests as the blocking probability says", () => {
    const { node } = analyze(shape);

    expectConverged(
      simulate(shape, (run) => run.rejectionRatio),
      node.rejectionProbability,
      0.002,
    );
  });

  it("matches the mean latency of the requests that get in", () => {
    const { requestClass } = analyze(shape);

    expectConverged(
      simulate(shape, (run) => run.meanLatencyMs),
      requestClass.meanLatencyMs,
      0.005 * requestClass.meanLatencyMs,
    );
  });

  it("matches the mean number of requests waiting for a slot", () => {
    const { node } = analyze(shape);
    const waiting = node.resources.find((usage) => usage.resource === "queue")?.demand ?? 0;

    expectConverged(
      simulate(shape, (run) => run.meanQueueLength),
      waiting,
      0.005,
    );
  });
});

describe("convergence", () => {
  it("narrows as the runs get longer", () => {
    const shape: ServerShape = {
      ratePerSecond: 50,
      serviceMs: 10,
      cores: 1,
      slots: 100_000,
      waitingRoom: 0,
      durationMs: 30_000,
    };

    const short = simulate(shape, (run) => run.meanLatencyMs);
    const long = simulate({ ...shape, durationMs: 16 * 30_000 }, (run) => run.meanLatencyMs);

    // Sixteen times the requests: the standard error falls by about four, far below the
    // threshold of a half used here to leave room for chance.
    expect(long.standardError).toBeLessThan(0.5 * short.standardError);
  });
});
