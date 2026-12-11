import { describe, expect, it } from "vitest";
import { chainInput, type ChainOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

function run(options: ChainOptions) {
  const result = runDiscreteEventSimulation(
    chainInput({ withLoadBalancer: true, replicas: 4, ...options }),
  );
  const server = result.nodes.find((node) => node.nodeId === "api-0");
  const metrics = result.classes[0];
  if (server === undefined || metrics === undefined) {
    throw new Error("The result is incomplete.");
  }
  return { server, metrics };
}

describe("least connections routing", () => {
  it("sends each call to the replica with the fewest in progress", () => {
    // Long requests overlap, so the replicas are never all equally loaded at an arrival.
    const { server } = run({
      lbStrategy: "least-connections",
      ratePerSecond: 60,
      cpuTimeMs: 60,
      cores: 1,
      maxConcurrency: 4,
      maxQueue: 0,
      durationMs: 20_000,
    });
    const arrivals = server.replicas.map((replica) => replica.arrivals);

    expect(Math.max(...arrivals) - Math.min(...arrivals)).toBeLessThan(0.1 * Math.max(...arrivals));
  });

  it("turns fewer requests away than round robin when service times vary", () => {
    // The same arrivals and service times meet both strategies (common random numbers).
    const options = {
      ratePerSecond: 150,
      cpuTimeMs: 20,
      cores: 1,
      maxConcurrency: 2,
      maxQueue: 1,
      durationMs: 20_000,
    } as const;
    const leastConnections = run({ ...options, lbStrategy: "least-connections" });
    const roundRobin = run({ ...options, lbStrategy: "round-robin" });

    expect(leastConnections.metrics.arrived).toBe(roundRobin.metrics.arrived);
    expect(leastConnections.metrics.rejected).toBeLessThan(roundRobin.metrics.rejected);
  });

  it("gives a lower mean latency than round robin at the same load", () => {
    const options = {
      ratePerSecond: 150,
      cpuTimeMs: 20,
      cores: 1,
      maxConcurrency: 50,
      durationMs: 20_000,
    } as const;

    expect(run({ ...options, lbStrategy: "least-connections" }).metrics.meanLatencyMs).toBeLessThan(
      run({ ...options, lbStrategy: "round-robin" }).metrics.meanLatencyMs,
    );
  });
});
