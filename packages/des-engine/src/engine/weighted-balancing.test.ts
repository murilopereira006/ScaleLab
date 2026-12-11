import { ValidationError } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

const input = chainInput({
  withLoadBalancer: true,
  replicas: 3,
  lbStrategy: "weighted",
  ratePerSecond: 100,
  durationMs: 12_000,
  arrivalModel: "deterministic",
});

describe("weighted load balancing", () => {
  it("shares the requests in proportion to the weights", () => {
    const result = runDiscreteEventSimulation(input, { replicaWeights: { lb: [5, 3, 2] } });
    const arrivals = result.nodes
      .find((node) => node.nodeId === "api-0")
      ?.replicas.map((r) => r.arrivals);
    const total = result.classes[0]?.arrived ?? 0;

    expect(arrivals?.reduce((sum, count) => sum + count, 0)).toBe(total);
    expect(arrivals?.[0]).toBeCloseTo(total * 0.5, -1);
    expect(arrivals?.[1]).toBeCloseTo(total * 0.3, -1);
    expect(arrivals?.[2]).toBeCloseTo(total * 0.2, -1);
  });

  it("behaves like round robin when no weights are given", () => {
    const result = runDiscreteEventSimulation(input);
    const arrivals =
      result.nodes.find((node) => node.nodeId === "api-0")?.replicas.map((r) => r.arrivals) ?? [];

    expect(Math.max(...arrivals) - Math.min(...arrivals)).toBeLessThanOrEqual(1);
  });

  it("loads a heavier replica more, which shows in its rejections when it is small", () => {
    const small = chainInput({
      withLoadBalancer: true,
      replicas: 2,
      lbStrategy: "weighted",
      maxConcurrency: 1,
      maxQueue: 0,
      cpuTimeMs: 20,
      ratePerSecond: 60,
      durationMs: 10_000,
      arrivalModel: "deterministic",
    });
    const result = runDiscreteEventSimulation(small, {
      serviceTime: { kind: "constant" },
      replicaWeights: { lb: [4, 1] },
    });
    const replicas = result.nodes.find((node) => node.nodeId === "api-0")?.replicas ?? [];

    expect(replicas[0]?.rejections).toBeGreaterThan(replicas[1]?.rejections ?? 0);
  });

  it("refuses weights that make no sense", () => {
    expect(() => runDiscreteEventSimulation(input, { replicaWeights: { ghost: [1] } })).toThrow(
      ValidationError,
    );
    expect(() => runDiscreteEventSimulation(input, { replicaWeights: { lb: [1, 0, 1] } })).toThrow(
      ValidationError,
    );
  });
});
