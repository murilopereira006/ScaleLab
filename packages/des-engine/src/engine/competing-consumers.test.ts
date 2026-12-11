import { describe, expect, it } from "vitest";
import { asyncInput, type AsyncOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";
import type { SimulationOptions } from "./simulation";

function run(options: AsyncOptions, simulation: SimulationOptions = {}) {
  const result = runDiscreteEventSimulation(asyncInput(options), {
    serviceTime: { kind: "constant" },
    ...simulation,
  });
  const path = result.asyncPaths[0];
  const worker = result.nodes.find((node) => node.nodeId === "worker");
  if (path === undefined || worker === undefined) {
    throw new Error("The result is incomplete.");
  }
  return { result, path, worker };
}

const busy: AsyncOptions = {
  ratePerSecond: 80,
  workerConcurrency: 1,
  workerCores: 1,
  jobCpuTimeMs: 50,
  durationMs: 10_000,
};

describe("competing consumers", () => {
  it("lets the replicas of a worker share the messages of one queue", () => {
    const { worker, path } = run({ ...busy, workerReplicas: 4 });
    const taken = worker.replicas.map((replica) => replica.arrivals);

    expect(taken).toHaveLength(4);
    expect(taken.reduce((sum, count) => sum + count, 0)).toBe(path.started);
    expect(Math.min(...taken)).toBeGreaterThan(0.2 * path.started);
  });

  it("consumes each message once", () => {
    const { path } = run({ ...busy, workerReplicas: 3 });

    expect(path.started).toBe(path.completed + path.failed);
    expect(path.published).toBe(path.started + path.expired + path.backlogAtEnd);
  });

  it("drains the queue faster the more consumers there are", () => {
    const one = run({ ...busy, workerReplicas: 1 });
    const four = run({ ...busy, workerReplicas: 4 });

    // One consumer does 20 jobs per second against 80 arriving; four do 80.
    expect(one.path.peakBacklog).toBeGreaterThan(300);
    expect(four.path.peakBacklog).toBeLessThan(10);
    expect(four.path.meanWaitMs).toBeLessThan(one.path.meanWaitMs / 10);
  });

  it("never gives a replica more jobs than it has slots", () => {
    const { worker } = run({ ...busy, workerReplicas: 2, workerConcurrency: 3, workerCores: 8 });
    const slots = worker.resources.find((usage) => usage.resource === "concurrency");

    expect(slots?.capacity).toEqual({ kind: "bounded", value: 6 });
    expect(slots?.utilization).toBeLessThanOrEqual(1);
  });

  it("keeps consuming with the others when a replica fails", () => {
    const { path, worker } = run(
      { ...busy, workerReplicas: 3, ratePerSecond: 40 },
      { failures: [{ nodeId: "worker", replicaIndex: 0, atMs: 2000, durationMs: 4000 }] },
    );

    // The two replicas left (40 jobs per second) keep up with the 40 arriving.
    expect(path.peakBacklog).toBeLessThan(40);
    expect(path.failed).toBeGreaterThan(0);
    expect(worker.replicas[0]?.arrivals).toBeLessThan(worker.replicas[1]?.arrivals ?? 0);
    expect(path.started).toBe(path.completed + path.failed);
  });
});
