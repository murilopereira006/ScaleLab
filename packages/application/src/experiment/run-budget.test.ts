import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { RUN_BUDGET, assessRunBudget } from "./run-budget";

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

function input(ratePerSecond: number, durationMs: number, maxRetries = 0): SimulationInput {
  return {
    nodes: [
      { ...base, id: "c", kind: "traffic-generator" },
      {
        ...base,
        id: "a",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 1,
        maxConcurrencyPerReplica: 10,
        maxQueueLengthPerReplica: 10,
      },
    ],
    edges: [
      { id: "e", sourceNodeId: "c", targetNodeId: "a", connection: { ...connection, maxRetries } },
    ],
    requestClasses: [
      {
        id: "r" as never,
        name: "r",
        clientTimeoutMs: 1000,
        steps: [{ nodeId: "a" as never, cpuTimeMs: 1, diskIops: 0, connectionHoldTimeMs: 0 }],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: ratePerSecond },
      durationMs,
      classMix: [{ requestClassId: "r" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

describe("assessing the work of a run", () => {
  it("lets a small run go", () => {
    const assessment = assessRunBudget(input(100, 60_000));
    expect(assessment.level).toBe("ok");
    expect(assessment.expectedRequests).toBe(6000);
    expect(assessment.estimatedEvents).toBe(6000 * 4);
  });

  it("asks first about a run that takes many requests or events", () => {
    const assessment = assessRunBudget(input(2000, 120_000));
    expect(assessment.level).toBe("heavy");
    expect(assessment.exceeded).toContain("requests");
  });

  it("refuses a run past the limits, and says which", () => {
    expect(assessRunBudget(input(5000, 600_000)).exceeded).toEqual(["requests"]);
    // Fewer requests, but every call may be tried again several times.
    expect(assessRunBudget(input(3000, 600_000, 3)).exceeded).toEqual(["events"]);
    expect(assessRunBudget(input(1, RUN_BUDGET.maxDurationMs + 1)).exceeded).toEqual(["duration"]);
    expect(assessRunBudget(input(5000, 600_000)).level).toBe("refused");
  });

  it("counts the retries a connection allows, so the estimate is on the safe side", () => {
    const plain = assessRunBudget(input(100, 60_000, 0)).estimatedEvents;
    const retrying = assessRunBudget(input(100, 60_000, 3)).estimatedEvents;
    expect(retrying).toBeGreaterThan(plain);
  });

  it("counts nothing for a workload with no classes", () => {
    const empty = {
      ...input(100, 60_000),
      workload: { ...input(100, 60_000).workload, classMix: [] },
    };
    expect(assessRunBudget(empty).estimatedEvents).toBe(6000 * 2);
  });
});
