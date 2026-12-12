import { describe, expect, it } from "vitest";
import { VirtualClock } from "../clock/virtual-clock";
import { BoundedFifoQueue } from "../queues/bounded-fifo-queue";
import { CpuStation } from "../runtime/cpu-station";
import { ResourcePool } from "./resource-pool";

describe("a pool that is resized", () => {
  it("takes more calls when it grows, and none while a cut is not yet paid for", () => {
    const pool = new ResourcePool(2, new VirtualClock());
    pool.tryAcquire();
    pool.tryAcquire();

    pool.resize(3);
    expect(pool.tryAcquire()).toBe(true);

    pool.resize(1);
    // Three calls hold units of a pool of one: they keep them, and nothing new gets in.
    expect(pool.inUse).toBe(3);
    expect(pool.available).toBe(0);
    expect(pool.tryAcquire()).toBe(false);
    pool.release();
    pool.release();
    expect(pool.tryAcquire()).toBe(false);
    pool.release();
    expect(pool.tryAcquire()).toBe(true);
  });

  it("measures use against the capacity it had, not the one it has now", () => {
    const clock = new VirtualClock();
    const pool = new ResourcePool(2, clock);
    pool.tryAcquire();
    clock.advanceTo(100);
    pool.resize(4);
    clock.advanceTo(300);

    // One unit busy throughout; capacity 2 for 100 ms and 4 for 200 ms: 10/3 on average.
    expect(pool.meanCapacity()).toBeCloseTo(1000 / 300, 9);
    expect(pool.utilization()).toBeCloseTo(1 / (1000 / 300), 9);
  });

  it("refuses a size that is not a whole number of at least one", () => {
    expect(() => {
      new ResourcePool(1, new VirtualClock()).resize(0);
    }).toThrow();
  });
});

describe("a queue whose limit changes", () => {
  it("refuses new arrivals above a lowered limit and keeps those already waiting", () => {
    const queue = new BoundedFifoQueue<string>(3, new VirtualClock());
    queue.offer(1, "a");
    queue.offer(2, "b");
    queue.offer(3, "c");

    queue.setCapacity(2);

    expect(queue.length).toBe(3);
    expect(queue.offer(4, "d")).toBe("rejected");
    queue.take();
    queue.take();
    expect(queue.offer(5, "e")).toBe("queued");
    queue.setCapacity(10);
    expect(queue.offer(6, "f")).toBe("queued");
  });
});

describe("a CPU that is resized", () => {
  it("changes its servers and speed, and averages the cores it had", () => {
    const clock = new VirtualClock();
    const cpu = new CpuStation(2, clock);
    clock.advanceTo(100);

    cpu.resize(3.5);

    expect(cpu.servers).toBe(3);
    expect(cpu.speed).toBeCloseTo(3.5 / 3, 9);
    expect(cpu.pool.capacity).toBe(3);
    clock.advanceTo(300);
    expect(cpu.meanTotalCores()).toBeCloseTo((2 * 100 + 3.5 * 200) / 300, 9);
    expect(cpu.durationMs(10)).toBeCloseTo(10 / (3.5 / 3), 9);
  });
});
