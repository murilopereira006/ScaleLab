import { describe, expect, it } from "vitest";
import { chainInput, type ChainOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

const constant = { serviceTime: { kind: "constant" } } as const;

function run(options: ChainOptions) {
  const result = runDiscreteEventSimulation(
    chainInput({ arrivalModel: "deterministic", ...options }),
    constant,
  );
  const metrics = result.classes[0];
  if (metrics === undefined) {
    throw new Error("The result has no classes.");
  }
  const hostCpu = result.nodes
    .find((node) => node.nodeId === "host")
    ?.resources.find((usage) => usage.resource === "cpu");
  return { result, metrics, hostCpu };
}

describe("shared host", () => {
  it("makes no difference while the host has the cores its nodes ask for", () => {
    const alone = run({ steps: 2, cpuTimeMs: 20, cores: 2, ratePerSecond: 10 });
    const hosted = run({ steps: 2, cpuTimeMs: 20, cores: 2, ratePerSecond: 10, hostCores: 8 });

    expect(hosted.metrics.meanLatencyMs).toBeCloseTo(alone.metrics.meanLatencyMs, 6);
    expect(hosted.metrics.meanLatencyMs).toBeCloseTo(40, 6);
  });

  it("slows the nodes down when they compete for the cores of the host", () => {
    // Two requests in service at once on a one-core host: each runs at half speed.
    const alone = run({ cpuTimeMs: 50, cores: 4, ratePerSecond: 30, durationMs: 1000 });
    const hosted = run({
      cpuTimeMs: 50,
      cores: 4,
      ratePerSecond: 30,
      durationMs: 1000,
      hostCores: 1,
    });

    expect(alone.metrics.meanLatencyMs).toBeCloseTo(50, 6);
    expect(hosted.metrics.meanLatencyMs).toBeGreaterThan(80);
  });

  it("cannot do more work than its cores allow", () => {
    // 30 requests per second of 50 ms keep 1.5 cores busy; the host has 1.
    const hosted = run({
      cpuTimeMs: 50,
      cores: 4,
      ratePerSecond: 30,
      durationMs: 10_000,
      hostCores: 1,
    });

    // All the work (about 300 x 50 ms) takes at least that long on one core.
    expect(hosted.metrics.completed).toBe(hosted.metrics.arrived);
    expect(hosted.result.simulatedDurationMs).toBeGreaterThanOrEqual(
      hosted.metrics.arrived * 50 - 1,
    );
    expect(hosted.hostCpu?.utilization).toBeGreaterThan(1);
    expect(hosted.hostCpu?.status).toBe("saturated");
  });

  it("is shared by all the nodes nested in it, whichever step they run", () => {
    const hosted = run({
      steps: 3,
      cpuTimeMs: 30,
      cores: 4,
      ratePerSecond: 15,
      durationMs: 10_000,
      hostCores: 1,
    });

    // 15 requests per second of 3 x 30 ms need 1.35 cores of the 1 available.
    expect(hosted.result.simulatedDurationMs).toBeGreaterThanOrEqual(
      hosted.metrics.arrived * 90 - 1,
    );
  });

  it("reports how loaded the host is and its memory", () => {
    const { result, hostCpu } = run({ cpuTimeMs: 10, ratePerSecond: 20, hostCores: 4 });
    const host = result.nodes.find((node) => node.nodeId === "host");

    expect(hostCpu?.capacity).toEqual({ kind: "bounded", value: 4 });
    expect(hostCpu?.utilization).toBeLessThan(1);
    expect(host?.resources.map((usage) => usage.resource)).toEqual(["cpu", "disk-iops", "memory"]);
  });
});
