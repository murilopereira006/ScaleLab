import { describe, expect, it } from "vitest";
import { analyzeMMcK } from "../queueing";
import { analyzeAsyncPath, type AsyncPathParameters } from "./index";

const base: AsyncPathParameters = {
  maxMessages: 1000,
  retentionMs: 60_000,
  publishRatePerSecond: 10,
  workerSlots: 4,
  jobHoldTimeMs: 100,
  workerCores: 4,
  jobCpuTimeMs: 20,
};

describe("analyzeAsyncPath", () => {
  it("takes the capacity of the workers from their slots or their CPU, whichever is lower", () => {
    // 4 slots of 100 ms allow 40 jobs per second; 4 cores of 20 ms allow 200.
    expect(analyzeAsyncPath(base).consumerCapacityPerSecond).toBeCloseTo(40, 10);
    // With 200 ms of CPU per job the CPU allows only 20.
    expect(analyzeAsyncPath({ ...base, jobCpuTimeMs: 200 }).consumerCapacityPerSecond).toBeCloseTo(
      20,
      10,
    );
  });

  it("keeps up when the workers have room, with a small wait and no rejection", () => {
    const analysis = analyzeAsyncPath(base);

    expect(analysis.utilization).toBeCloseTo(0.25, 10);
    expect(analysis.status).toBe("ok");
    expect(analysis.secondsUntilFull).toBeNull();
    expect(analysis.rejectionProbability).toBeLessThan(1e-12);
    expect(analysis.exceedsRetention).toBe(false);
  });

  it("matches the M/M/c/K model for the wait and the job latency", () => {
    const analysis = analyzeAsyncPath(base);
    const model = analyzeMMcK(10, 10, 4, 1004);

    expect(analysis.meanMessageAgeMs).toBeCloseTo(model.meanWaitSeconds * 1000, 8);
    expect(analysis.jobLatencyMs).toBeCloseTo(model.meanResponseSeconds * 1000, 8);
    expect(analysis.queue.demand).toBeCloseTo(model.meanQueueLength, 10);
  });

  it("lets a backlog build up and says when the queue will be full if the workers fall behind", () => {
    const analysis = analyzeAsyncPath({ ...base, publishRatePerSecond: 100 });

    // 100 published per second against 40 consumed: the backlog grows by 60 per second.
    expect(analysis.status).toBe("saturated");
    expect(analysis.secondsUntilFull).toBeCloseTo(1000 / 60, 10);
    expect(analysis.rejectionProbability).toBeGreaterThan(0.5);
  });

  it("turns messages old when the queue is full: age is queue size over consumption rate", () => {
    const analysis = analyzeAsyncPath({ ...base, publishRatePerSecond: 1000 });

    expect(analysis.meanMessageAgeMs).toBeGreaterThan(20_000);
    expect(analysis.meanMessageAgeMs).toBeLessThan(25_000 + 100);
  });

  it("flags messages that wait longer than the queue keeps them", () => {
    const analysis = analyzeAsyncPath({ ...base, publishRatePerSecond: 1000, retentionMs: 5000 });

    expect(analysis.exceedsRetention).toBe(true);
  });

  it("reports a queue nobody consumes as saturated", () => {
    const analysis = analyzeAsyncPath({ ...base, workerSlots: null });

    expect(analysis.status).toBe("saturated");
    expect(analysis.consumerCapacityPerSecond).toBe(0);
    expect(analysis.secondsUntilFull).toBeCloseTo(100, 10);
    expect(analysis.meanMessageAgeMs).toBe(Number.POSITIVE_INFINITY);
    expect(analysis.exceedsRetention).toBe(true);
  });

  it("is idle without messages, even with no consumer", () => {
    expect(analyzeAsyncPath({ ...base, publishRatePerSecond: 0 }).status).toBe("idle");
    expect(analyzeAsyncPath({ ...base, publishRatePerSecond: 0, workerSlots: null }).status).toBe(
      "idle",
    );
  });

  it("has a latency that grows with the load", () => {
    const latencies = [5, 20, 30, 38].map(
      (publishRatePerSecond) => analyzeAsyncPath({ ...base, publishRatePerSecond }).jobLatencyMs,
    );

    expect(latencies).toEqual([...latencies].sort((a, b) => a - b));
  });

  it("adds more workers to reduce the wait", () => {
    const few = analyzeAsyncPath({ ...base, publishRatePerSecond: 35, workerSlots: 4 });
    const many = analyzeAsyncPath({
      ...base,
      publishRatePerSecond: 35,
      workerSlots: 8,
      workerCores: 8,
    });

    expect(many.meanMessageAgeMs).toBeLessThan(few.meanMessageAgeMs);
  });
});

describe("analyzeAsyncPath with jobs that never finish", () => {
  it("treats workers whose jobs take forever as consuming nothing", () => {
    const analysis = analyzeAsyncPath({ ...base, jobHoldTimeMs: Number.POSITIVE_INFINITY });

    expect(analysis.consumerCapacityPerSecond).toBe(0);
    expect(analysis.status).toBe("saturated");
    expect(analysis.secondsUntilFull).toBeCloseTo(100, 10);
  });
});
