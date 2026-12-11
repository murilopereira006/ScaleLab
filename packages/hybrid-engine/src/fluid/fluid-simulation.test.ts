import { analyzeArchitecture } from "@scalelab/analytical-engine";
import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { simulateFluid } from "./fluid-simulation";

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

function server(
  profile: SimulationInput["workload"]["profile"],
  slots = 1000,
  queue = 1000,
): SimulationInput {
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 16,
        maxConcurrencyPerReplica: slots,
        maxQueueLengthPerReplica: queue,
      },
    ],
    edges: [{ id: "e", sourceNodeId: "client", targetNodeId: "api", connection }],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 60_000,
        steps: [{ nodeId: "api" as never, cpuTimeMs: 10, diskIops: 0, connectionHoldTimeMs: 0 }],
      },
    ],
    workload: {
      profile,
      durationMs: 10_000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

describe("simulateFluid", () => {
  it("gives every step the steady state of the analytical engine at a constant rate", () => {
    const input = server({ kind: "constant", requestsPerSecond: 200 });
    const frames = simulateFluid(input, { stepMs: 500 });
    const analysis = analyzeArchitecture(input);
    const node = analysis.nodes.find((entry) => entry.nodeId === "api");

    expect(frames).toHaveLength(20);
    for (const frame of frames) {
      expect(frame.nodes.find((entry) => entry.nodeId === "api")?.utilization).toBeCloseTo(
        node?.resources.find((usage) => usage.resource === "cpu")?.utilization ?? 0,
        9,
      );
      expect(frame.classes[0]?.meanLatencyMs).toBeCloseTo(
        analysis.classes[0]?.meanLatencyMs ?? 0,
        9,
      );
    }
  });

  it("evolves with a ramp: utilization rises from step to step", () => {
    const frames = simulateFluid(
      server({ kind: "ramp", startRequestsPerSecond: 50, endRequestsPerSecond: 350 }),
      { stepMs: 1000 },
    );
    const utilization = frames.map(
      (frame) => frame.nodes.find((entry) => entry.nodeId === "api")?.utilization ?? 0,
    );

    expect(utilization).toEqual([...utilization].sort((a, b) => a - b));
    expect(utilization.at(-1) ?? 0).toBeGreaterThan(2 * (utilization[0] ?? 1));
  });

  it("conserves the requests: arrivals at the node are the requests of the step, and each request completes or is turned away", () => {
    const frames = simulateFluid(server({ kind: "constant", requestsPerSecond: 500 }, 2, 1), {
      stepMs: 250,
    });

    for (const frame of frames) {
      const requestClass = frame.classes[0];
      expect(frame.nodes.find((entry) => entry.nodeId === "api")?.arrivals).toBeCloseTo(
        requestClass?.requests ?? 0,
        9,
      );
      expect((requestClass?.completed ?? 0) + (requestClass?.rejected ?? 0)).toBeCloseTo(
        requestClass?.requests ?? 0,
        9,
      );
    }
    expect(frames[0]?.classes[0]?.rejected).toBeGreaterThan(0);
  });

  it("adds the extra delay of a connection to the latency", () => {
    const input = server({ kind: "constant", requestsPerSecond: 100 });
    const plain = simulateFluid(input, { stepMs: 1000 })[0];
    const delayed = simulateFluid(input, { stepMs: 1000, extraLatencyMs: new Map([["e", 25]]) })[0];

    expect(
      (delayed?.classes[0]?.meanLatencyMs ?? 0) - (plain?.classes[0]?.meanLatencyMs ?? 0),
    ).toBeCloseTo(25, 6);
  });

  it("does the same thing every time", () => {
    const input = server({ kind: "ramp", startRequestsPerSecond: 10, endRequestsPerSecond: 300 });

    expect(simulateFluid(input, { stepMs: 700 })).toEqual(simulateFluid(input, { stepMs: 700 }));
  });
});
