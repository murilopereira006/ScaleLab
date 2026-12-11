import { ValidationError } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import {
  asyncInput,
  cacheAsideInput,
  chainInput,
  type AsyncOptions,
  type ChainOptions,
} from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";
import type { FailureSpec } from "./simulation";

const constant = { serviceTime: { kind: "constant" } } as const;

function runChain(options: ChainOptions, failures: readonly FailureSpec[]) {
  const result = runDiscreteEventSimulation(
    chainInput({ arrivalModel: "deterministic", ...options }),
    { ...constant, failures },
  );
  const metrics = result.classes[0];
  if (metrics === undefined) {
    throw new Error("The result has no classes.");
  }
  const node = (id: string) => result.nodes.find((entry) => entry.nodeId === id);
  return { result, metrics, node };
}

describe("failure injection", () => {
  it("refuses the calls that arrive while the node is down, and serves the rest", () => {
    const { metrics, node } = runChain({ ratePerSecond: 10, cpuTimeMs: 5 }, [
      { nodeId: "api-0", atMs: 2000, durationMs: 1000 },
    ]);

    // About ten requests arrive during the second of outage.
    expect(metrics.failed).toBeGreaterThanOrEqual(9);
    expect(metrics.failed).toBeLessThanOrEqual(11);
    expect(metrics.completed + metrics.failed).toBe(metrics.arrived);
    expect(node("api-0")?.downtimeMs).toBeCloseTo(1000, 6);
    expect(node("api-0")?.refusals).toBe(metrics.failed);
  });

  it("loses the work in progress when the node crashes", () => {
    // Each request takes 500 ms, so about five are in service at the moment of the crash.
    const withCrash = runChain({ ratePerSecond: 10, cpuTimeMs: 500, cores: 16 }, [
      { nodeId: "api-0", atMs: 2000, durationMs: 100 },
    ]);

    // The ones that arrive in the 100 ms outage (one) plus the ones in service.
    expect(withCrash.metrics.failed).toBeGreaterThanOrEqual(5);
    expect(withCrash.metrics.completed + withCrash.metrics.failed).toBe(withCrash.metrics.arrived);
    // Their resources were given back: nothing stays busy forever.
    const slots = withCrash
      .node("api-0")
      ?.resources.find((usage) => usage.resource === "concurrency");
    expect(slots?.utilization).toBeLessThan(0.1);
  });

  it("takes down everything nested in a server that fails", () => {
    const { node, metrics } = runChain({ ratePerSecond: 10, cpuTimeMs: 5, hostCores: 4 }, [
      { nodeId: "host", atMs: 2000, durationMs: 1000 },
    ]);

    expect(node("api-0")?.downtimeMs).toBeCloseTo(1000, 6);
    expect(node("host")?.downtimeMs).toBeCloseTo(1000, 6);
    expect(metrics.failed).toBeGreaterThan(8);
  });

  it("does not recover when no duration is given", () => {
    const { metrics, node, result } = runChain({ ratePerSecond: 10, cpuTimeMs: 5 }, [
      { nodeId: "api-0", atMs: 5000, durationMs: null },
    ]);

    expect(metrics.completed).toBeGreaterThan(40);
    expect(metrics.failed).toBeGreaterThan(40);
    expect(node("api-0")?.downtimeMs).toBeCloseTo(result.simulatedDurationMs - 5000, 6);
  });

  it("lets retries bridge an outage that is shorter than they last", () => {
    const options = { ratePerSecond: 10, cpuTimeMs: 5 };
    const without = runChain(options, [{ nodeId: "api-0", atMs: 2000, durationMs: 1000 }]);
    const withRetries = runChain(
      { ...options, maxRetries: 4, retryBackoff: "fixed", retryBackoffBaseMs: 300 },
      [{ nodeId: "api-0", atMs: 2000, durationMs: 1000 }],
    );

    expect(withRetries.metrics.failed).toBeLessThan(without.metrics.failed);
    expect(withRetries.metrics.retries).toBeGreaterThan(0);
  });

  it("brings a cache back empty, so its hit ratio drops after the outage", () => {
    const ratio = (failures: readonly FailureSpec[]) => {
      const result = runDiscreteEventSimulation(
        cacheAsideInput({ ratePerSecond: 100, durationMs: 20_000, arrivalModel: "deterministic" }),
        { cacheStart: "warm", failures },
      );
      const cache = result.nodes.find((node) => node.nodeId === "cache");
      return (cache?.cacheHits ?? 0) / (cache?.cacheLookups ?? 1);
    };

    expect(ratio([{ nodeId: "cache", atMs: 5000, durationMs: 500 }])).toBeLessThan(
      ratio([]) - 0.02,
    );
  });

  it("holds the messages while the worker is down and delivers them after", () => {
    const run = (failures: readonly FailureSpec[], options: AsyncOptions = {}) =>
      runDiscreteEventSimulation(
        asyncInput({ ratePerSecond: 20, jobCpuTimeMs: 50, durationMs: 5000, ...options }),
        { ...constant, failures },
      );
    const result = run([{ nodeId: "worker", atMs: 1000, durationMs: 2000 }]);
    const path = result.asyncPaths[0];

    expect(path?.peakBacklog).toBeGreaterThan(30);
    expect(path?.backlogAtEnd).toBe(0);
    expect(path?.started).toBe((path?.completed ?? 0) + (path?.failed ?? 0));
    expect(path?.failed).toBeGreaterThan(0);
    // The requests were not held up: publishing worked all along.
    expect(result.classes[0]?.completed).toBe(result.classes[0]?.arrived);
  });

  it("rejects failures that refer to nothing or that make no sense", () => {
    const run = (failures: readonly FailureSpec[]) =>
      runDiscreteEventSimulation(chainInput(), { failures });

    expect(() => run([{ nodeId: "ghost", atMs: 0, durationMs: 1 }])).toThrow(ValidationError);
    expect(() => run([{ nodeId: "api-0", atMs: -1, durationMs: 1 }])).toThrow(ValidationError);
    expect(() => run([{ nodeId: "api-0", atMs: 1, durationMs: 0 }])).toThrow(ValidationError);
  });
});
