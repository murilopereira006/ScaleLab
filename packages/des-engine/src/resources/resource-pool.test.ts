import { ExecutionError } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { VirtualClock } from "../clock/virtual-clock";
import { ResourcePool } from "./resource-pool";
import { TimeWeightedAverage } from "./time-weighted-average";

describe("ResourcePool", () => {
  it("hands out units until it is full and takes them back on release", () => {
    const pool = new ResourcePool(2, new VirtualClock());

    expect(pool.tryAcquire()).toBe(true);
    expect(pool.tryAcquire()).toBe(true);
    expect(pool.tryAcquire()).toBe(false);
    expect(pool.inUse).toBe(2);
    expect(pool.available).toBe(0);

    pool.release();
    expect(pool.available).toBe(1);
    expect(pool.tryAcquire()).toBe(true);
  });

  it("refuses to release a unit nobody holds", () => {
    const pool = new ResourcePool(1, new VirtualClock());

    expect(() => {
      pool.release();
    }).toThrow(ExecutionError);
  });

  it("needs a whole, positive capacity", () => {
    for (const capacity of [0, -1, 1.5, Number.NaN]) {
      expect(() => new ResourcePool(capacity, new VirtualClock())).toThrow(ExecutionError);
    }
  });

  it("measures utilization over virtual time", () => {
    const clock = new VirtualClock();
    const pool = new ResourcePool(4, clock);

    pool.tryAcquire(); // 1 busy from 0 to 10
    clock.advanceTo(10);
    pool.tryAcquire(); // 2 busy from 10 to 20
    clock.advanceTo(20);

    expect(pool.meanInUse()).toBeCloseTo(1.5, 12);
    expect(pool.utilization()).toBeCloseTo(0.375, 12);
    expect(pool.peakInUse).toBe(2);
  });
});

describe("TimeWeightedAverage", () => {
  it("weights each value by how long it lasted", () => {
    const average = new TimeWeightedAverage();
    average.update(0, 4);
    average.update(3, 8);

    expect(average.mean(4)).toBeCloseTo(5, 12);
    expect(average.current).toBe(8);
    expect(average.peak).toBe(8);
  });

  it("reports the current value when no time has passed", () => {
    expect(new TimeWeightedAverage(5, 3).mean(5)).toBe(3);
  });
});
