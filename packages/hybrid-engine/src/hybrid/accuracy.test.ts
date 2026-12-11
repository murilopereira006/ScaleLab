import { runDiscreteEventSimulation } from "@scalelab/des-engine";
import { describe, expect, it } from "vitest";
import { webArchitecture, type ArchitectureOptions } from "../testing/architectures";
import { runHybridSimulation } from "./hybrid-simulation";

/**
 * How far the hybrid run is from the discrete-event run of the same architecture and seeds, which
 * is what it approximates (ADR 0012). Each case is run with three seeds and the figures are
 * averaged; the tolerances below are set above the errors measured (see
 * docs/mathematical-models/hybrid-engine.md) and are what this engine promises, no more.
 */
const SEEDS = [1, 2, 3] as const;

interface Comparison {
  readonly latencyErrorPercent: number;
  readonly completedGap: number;
  readonly databaseUtilizationGap: number;
}

function compare(options: ArchitectureOptions): Comparison {
  let hybridLatency = 0;
  let discreteLatency = 0;
  let completedGap = 0;
  let utilizationGap = 0;
  for (const seed of SEEDS) {
    const input = webArchitecture({ ...options, seed });
    const hybrid = runHybridSimulation(input);
    const discrete = runDiscreteEventSimulation(input);
    const hybridClass = hybrid.classes[0];
    const discreteClass = discrete.classes[0];
    hybridLatency += hybridClass?.meanLatencyMs ?? 0;
    discreteLatency += discreteClass?.meanLatencyMs ?? 0;
    completedGap += Math.abs(
      (hybridClass?.completed ?? 0) / (hybridClass?.requests ?? 1) -
        (discreteClass?.completed ?? 0) / (discreteClass?.arrived ?? 1),
    );
    const cpu = (
      nodes: readonly {
        nodeId: string;
        resources: readonly { resource: string; utilization: number }[];
      }[],
    ) =>
      nodes
        .find((node) => node.nodeId === "db")
        ?.resources.find((usage) => usage.resource === "cpu")?.utilization ?? 0;
    utilizationGap += Math.abs(cpu(hybrid.nodes) - cpu(discrete.nodes));
  }
  return {
    latencyErrorPercent: (100 * (hybridLatency - discreteLatency)) / discreteLatency,
    completedGap: completedGap / SEEDS.length,
    databaseUtilizationGap: utilizationGap / SEEDS.length,
  };
}

describe("hybrid approximation accuracy against the discrete-event engine", () => {
  const cases: readonly {
    name: string;
    options: ArchitectureOptions;
    latencyTolerancePercent: number;
  }[] = [
    {
      name: "nothing busy (all fluid)",
      options: { ratePerSecond: 300, durationMs: 60_000 },
      latencyTolerancePercent: 3,
    },
    {
      name: "database 80% busy",
      options: { ratePerSecond: 800, durationMs: 60_000 },
      latencyTolerancePercent: 5,
    },
    {
      name: "database 90% busy",
      options: { ratePerSecond: 900, durationMs: 60_000 },
      latencyTolerancePercent: 5,
    },
    {
      name: "database overloaded (120%)",
      options: { ratePerSecond: 1200, durationMs: 60_000 },
      latencyTolerancePercent: 8,
    },
    {
      name: "ramp from 100 to 900 requests per second",
      options: {
        ratePerSecond: 0,
        durationMs: 60_000,
        profile: { kind: "ramp", startRequestsPerSecond: 100, endRequestsPerSecond: 900 },
      },
      latencyTolerancePercent: 6,
    },
    {
      name: "a different node is the busy one",
      options: { ratePerSecond: 3000, dbCores: 64, durationMs: 60_000, otherReplicas: 1 },
      latencyTolerancePercent: 5,
    },
  ];

  for (const { name, options, latencyTolerancePercent } of cases) {
    it(`stays within tolerance: ${name}`, () => {
      const result = compare(options);

      expect(Math.abs(result.latencyErrorPercent)).toBeLessThan(latencyTolerancePercent);
      expect(result.completedGap).toBeLessThan(0.01);
      expect(result.databaseUtilizationGap).toBeLessThan(0.02);
    });
  }

  it("counts the arrivals of the workload as the discrete run does, up to chance", () => {
    const input = webArchitecture({ ratePerSecond: 400, durationMs: 30_000 });
    const hybrid = runHybridSimulation(input);
    const discrete = runDiscreteEventSimulation(input);

    // The hybrid counts the expected requests; the discrete run draws them, so they differ by chance only.
    const expected = hybrid.classes[0]?.requests ?? 0;
    const drawn = discrete.classes[0]?.arrived ?? 0;
    expect(Math.abs(drawn - expected) / expected).toBeLessThan(0.03);
  });
});
