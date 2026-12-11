import { describe, expect, it } from "vitest";
import { chainInput, type ChainOptions } from "../testing/scenarios";
import { buildSimulationModel } from "../model/simulation-model";
import { runDiscreteEventSimulation } from "./discrete-event-engine";
import { Simulation } from "./simulation";

const constant = { serviceTime: { kind: "constant" } } as const;

function run(options: ChainOptions) {
  const result = runDiscreteEventSimulation(
    chainInput({ withLoadBalancer: true, arrivalModel: "deterministic", ...options }),
    constant,
  );
  const server = result.nodes.find((node) => node.nodeId === "api-0");
  if (server === undefined) {
    throw new Error("No server.");
  }
  return { result, server };
}

describe("round robin load balancing", () => {
  it("spreads the requests evenly among the replicas", () => {
    const { server, result } = run({ replicas: 4, ratePerSecond: 100, durationMs: 10_000 });
    const arrivals = server.replicas.map((replica) => replica.arrivals);

    expect(arrivals).toHaveLength(4);
    expect(Math.max(...arrivals) - Math.min(...arrivals)).toBeLessThanOrEqual(1);
    expect(arrivals.reduce((sum, count) => sum + count, 0)).toBe(result.classes[0]?.arrived);
  });

  it("is blind to how busy a replica is: a busy one still gets its turn", () => {
    // Two replicas of one slot and no waiting room; 10 ms requests, one every 12.5 ms. A pool of
    // two slots would never turn anyone away, but alternating strictly is no different here.
    // With 30 ms requests every other call finds its replica busy.
    const { server, result } = run({
      replicas: 2,
      maxConcurrency: 1,
      maxQueue: 0,
      cpuTimeMs: 30,
      ratePerSecond: 80,
      durationMs: 5000,
    });

    expect(server.rejections).toBeGreaterThan(0);
    expect(server.replicas[0]?.rejections).toBe(server.replicas[1]?.rejections);
    expect(result.classes[0]?.completed).toBeGreaterThan(0);
  });

  it("keeps a node without a balancer as one pool", () => {
    const { server } = run({ replicas: 4, withLoadBalancer: false, ratePerSecond: 50 });

    expect(server.replicas).toEqual([]);
  });

  it("adds up the capacity of the replicas", () => {
    const { server } = run({ replicas: 3, cores: 2, maxConcurrency: 5, ratePerSecond: 10 });
    const usage = (resource: string) =>
      server.resources.find((entry) => entry.resource === resource)?.capacity;

    expect(usage("cpu")).toEqual({ kind: "bounded", value: 6 });
    expect(usage("concurrency")).toEqual({ kind: "bounded", value: 15 });
  });

  it("gives back everything held, replica by replica", () => {
    const simulation = new Simulation(
      buildSimulationModel(
        chainInput({ withLoadBalancer: true, replicas: 3, ratePerSecond: 200, durationMs: 2000 }),
      ),
      {},
    );

    expect(simulation.run().classes[0]?.arrived).toBeGreaterThan(0);
    expect(simulation.heldResources()).toBe(0);
  });
});
