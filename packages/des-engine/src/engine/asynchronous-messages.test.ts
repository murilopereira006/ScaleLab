import { describe, expect, it } from "vitest";
import { asyncInput, type AsyncOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

function run(options: AsyncOptions) {
  const result = runDiscreteEventSimulation(asyncInput(options), {
    serviceTime: { kind: "constant" },
  });
  const path = result.asyncPaths[0];
  const metrics = result.classes[0];
  if (path === undefined || metrics === undefined) {
    throw new Error("The result is incomplete.");
  }
  return { result, path, metrics };
}

describe("asynchronous message delivery", () => {
  it("ends the request when the message is published, not when the job is done", () => {
    const { metrics, path } = run({ jobCpuTimeMs: 200, ratePerSecond: 5 });

    // 1 ms in the application server and 1 ms publishing: the 200 ms job is not waited for.
    expect(metrics.meanLatencyMs).toBeCloseTo(2, 6);
    expect(metrics.completed).toBe(metrics.arrived);
    expect(path.meanSojournMs).toBeCloseTo(200, 6);
  });

  it("gives the job a lifecycle and metrics of its own", () => {
    const { path, metrics, result } = run({ jobCpuTimeMs: 100, ratePerSecond: 10 });

    expect(path.queueNodeId).toBe("queue");
    expect(path.workerNodeId).toBe("worker");
    expect(path.published).toBe(metrics.arrived);
    expect(path.completed).toBe(path.published);
    expect(path.meanWaitMs).toBeCloseTo(0, 6);
    expect(path.meanSojournMs).toBeCloseTo(100, 6);
    // The worker's own CPU is used by the jobs, not by the requests.
    expect(result.nodes.find((node) => node.nodeId === "worker")?.arrivals).toBe(path.started);
  });

  it("builds a backlog when the worker cannot keep up, without slowing the requests down", () => {
    // 4 slots of 100 ms do 40 jobs per second; 80 arrive per second.
    const { path, metrics } = run({
      ratePerSecond: 80,
      workerConcurrency: 4,
      workerCores: 8,
      jobCpuTimeMs: 100,
      durationMs: 5000,
    });

    expect(path.peakBacklog).toBeGreaterThan(100);
    expect(path.meanWaitMs).toBeGreaterThan(500);
    expect(metrics.meanLatencyMs).toBeCloseTo(2, 6);
    expect(path.completed).toBe(path.published);
  });

  it("respects the concurrency of the worker", () => {
    const { result, path } = run({
      ratePerSecond: 100,
      workerConcurrency: 2,
      workerCores: 8,
      jobCpuTimeMs: 100,
      durationMs: 5000,
    });
    const slots = result.nodes
      .find((node) => node.nodeId === "worker")
      ?.resources.find((usage) => usage.resource === "concurrency");

    expect(slots?.capacity).toEqual({ kind: "bounded", value: 2 });
    // 2 slots of 100 ms do 20 jobs per second at most: the 5-second arrivals take 25 s to drain.
    expect(result.simulatedDurationMs).toBeGreaterThan(24_000);
    expect(path.completed).toBe(path.published);
  });

  it("turns the publisher away when the queue is full", () => {
    const { path, metrics } = run({
      ratePerSecond: 100,
      workerConcurrency: 1,
      workerCores: 1,
      jobCpuTimeMs: 100,
      maxMessages: 10,
      durationMs: 5000,
    });

    expect(path.rejected).toBeGreaterThan(0);
    expect(metrics.rejected).toBe(path.rejected);
    expect(path.peakBacklog).toBeLessThanOrEqual(10);
    expect(metrics.completed + metrics.rejected).toBe(metrics.arrived);
  });

  it("drops messages that stay in the queue past the retention time", () => {
    const { path } = run({
      ratePerSecond: 100,
      workerConcurrency: 1,
      workerCores: 1,
      jobCpuTimeMs: 100,
      retentionMs: 500,
      durationMs: 5000,
    });

    expect(path.expired).toBeGreaterThan(0);
    expect(path.published).toBe(path.started + path.expired + path.backlogAtEnd);
    expect(path.meanWaitMs).toBeLessThanOrEqual(500);
  });

  it("accounts for every job: started jobs complete or fail", () => {
    const { path } = run({ ratePerSecond: 50, workerConcurrency: 2, jobCpuTimeMs: 50 });

    expect(path.started).toBe(path.completed + path.failed);
  });
});
