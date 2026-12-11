import { ExecutionError } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { createDiscreteEventEngine, runDiscreteEventSimulation } from "./discrete-event-engine";
import { DES_ENGINE_INFO } from "./engine-info";

const constant = { serviceTime: { kind: "constant" } } as const;

function onlyClass(result: ReturnType<typeof runDiscreteEventSimulation>) {
  const [requestClass] = result.classes;
  if (requestClass === undefined) {
    throw new Error("The result has no classes.");
  }
  return requestClass;
}

describe("request lifecycle", () => {
  it("completes every request with the latency of its service when nothing waits", () => {
    const result = runDiscreteEventSimulation(
      chainInput({ ratePerSecond: 10, cpuTimeMs: 10, arrivalModel: "deterministic" }),
      constant,
    );
    const metrics = onlyClass(result);

    expect(metrics.arrived).toBeGreaterThan(90);
    expect(metrics.completed).toBe(metrics.arrived);
    expect(metrics.rejected).toBe(0);
    expect(metrics.meanLatencyMs).toBeCloseTo(10, 6);
    expect(metrics.maxLatencyMs).toBeCloseTo(10, 6);
  });

  it("walks the steps of the path one after the other", () => {
    const result = runDiscreteEventSimulation(
      chainInput({ steps: 3, ratePerSecond: 5, cpuTimeMs: 10, arrivalModel: "deterministic" }),
      constant,
    );

    expect(onlyClass(result).meanLatencyMs).toBeCloseTo(30, 6);
    for (const node of result.nodes.filter((entry) => entry.nodeId.startsWith("api"))) {
      expect(node.arrivals).toBe(onlyClass(result).arrived);
    }
  });

  it("measures the load it put on the CPU", () => {
    const result = runDiscreteEventSimulation(
      chainInput({ ratePerSecond: 20, cpuTimeMs: 10, arrivalModel: "deterministic" }),
      constant,
    );
    const cpu = result.nodes
      .find((node) => node.nodeId === "api-0")
      ?.resources.find((usage) => usage.resource === "cpu");

    // 20 requests per second of 10 ms each keep one core 20% busy.
    expect(cpu?.utilization).toBeGreaterThan(0.18);
    expect(cpu?.utilization).toBeLessThan(0.21);
  });

  it("rejects what does not fit when the queue is full, and counts every request once", () => {
    const result = runDiscreteEventSimulation(
      chainInput({
        ratePerSecond: 50,
        cpuTimeMs: 100,
        maxConcurrency: 1,
        maxQueue: 0,
        arrivalModel: "deterministic",
      }),
      constant,
    );
    const metrics = onlyClass(result);
    const node = result.nodes.find((entry) => entry.nodeId === "api-0");

    expect(metrics.rejected).toBeGreaterThan(0);
    expect(metrics.completed + metrics.rejected).toBe(metrics.arrived);
    expect(node?.rejections).toBe(metrics.rejected);
    // One request in service at a time, 100 ms each: about ten per second.
    expect(metrics.completed).toBeGreaterThan(90);
    expect(metrics.completed).toBeLessThan(105);
  });

  it("queues requests up to the limit of the node before rejecting", () => {
    const result = runDiscreteEventSimulation(
      chainInput({
        ratePerSecond: 50,
        cpuTimeMs: 100,
        maxConcurrency: 1,
        maxQueue: 5,
        arrivalModel: "deterministic",
      }),
      constant,
    );
    const node = result.nodes.find((entry) => entry.nodeId === "api-0");

    expect(node?.peakQueueLength).toBe(5);
    expect(onlyClass(result).rejected).toBeGreaterThan(0);
    expect(onlyClass(result).meanLatencyMs).toBeGreaterThan(300);
  });

  it("gives the same result for the same seed and a different one for another seed", () => {
    const run = (seed: number) => runDiscreteEventSimulation(chainInput({ seed, steps: 2 }));

    expect(run(7)).toEqual(run(7));
    expect(run(7).classes[0]?.meanLatencyMs).not.toBe(run(8).classes[0]?.meanLatencyMs);
  });

  it("fails when the run would exceed its event budget", () => {
    expect(() => runDiscreteEventSimulation(chainInput(), { maxEvents: 10 })).toThrow(
      ExecutionError,
    );
  });

  it("fits the common engine contract and records the engine version", () => {
    const engine = createDiscreteEventEngine();
    const result = engine.run(chainInput({ durationMs: 1000 }));

    expect(engine.info).toBe(DES_ENGINE_INFO);
    expect(result.engine).toBe(DES_ENGINE_INFO);
    expect(result.kind).toBe("discrete-event");
    expect(result.seed).toBe(1);
    expect(result.eventsProcessed).toBeGreaterThan(0);
  });
});
