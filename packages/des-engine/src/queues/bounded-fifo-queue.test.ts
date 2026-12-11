import { ExecutionError } from "@scalelab/simulation-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { VirtualClock } from "../clock/virtual-clock";
import { BoundedFifoQueue } from "./bounded-fifo-queue";

describe("BoundedFifoQueue", () => {
  it("serves items in the order they arrived", () => {
    const queue = new BoundedFifoQueue<string>(5, new VirtualClock());
    queue.offer(1, "a");
    queue.offer(2, "b");
    queue.offer(3, "c");

    expect(queue.take().next).toBe("a");
    expect(queue.take().next).toBe("b");
    expect(queue.take().next).toBe("c");
    expect(queue.take().next).toBeUndefined();
  });

  it("rejects an arrival when it is full and counts the rejection", () => {
    const queue = new BoundedFifoQueue<string>(2, new VirtualClock());

    expect(queue.offer(1, "a")).toBe("queued");
    expect(queue.offer(2, "b")).toBe("queued");
    expect(queue.offer(3, "c")).toBe("rejected");
    expect(queue.length).toBe(2);
    expect(queue.rejectedCount).toBe(1);
  });

  it("has no waiting room when its capacity is zero", () => {
    const queue = new BoundedFifoQueue<string>(0, new VirtualClock());

    expect(queue.offer(1, "a")).toBe("rejected");
  });

  it("drops items whose deadline has passed instead of serving them", () => {
    const clock = new VirtualClock();
    const queue = new BoundedFifoQueue<string>(5, clock);
    queue.offer(1, "stale", 10);
    queue.offer(2, "also-stale", 20);
    queue.offer(3, "fresh", 100);
    clock.advanceTo(20);

    const result = queue.take();

    expect(result.next).toBe("fresh");
    expect(result.expired).toEqual(["stale", "also-stale"]);
    expect(queue.expiredCount).toBe(2);
    expect(queue.length).toBe(0);
  });

  it("purges the expired items from the front, and only those", () => {
    const clock = new VirtualClock();
    const queue = new BoundedFifoQueue<string>(5, clock);
    queue.offer(1, "old", 10);
    queue.offer(2, "older-than-now", 20);
    queue.offer(3, "fresh", 100);
    clock.advanceTo(30);

    expect(queue.purgeExpired()).toEqual(["old", "older-than-now"]);
    expect(queue.length).toBe(1);
    expect(queue.purgeExpired()).toEqual([]);
    expect(queue.expiredCount).toBe(2);
  });

  it("tells the deadline of the item at the front", () => {
    const queue = new BoundedFifoQueue<string>(5, new VirtualClock());

    expect(queue.peekDeadline()).toBeUndefined();
    queue.offer(1, "a", 40);
    queue.offer(2, "b", 90);
    expect(queue.peekDeadline()).toBe(40);
  });

  it("removes an item from the middle", () => {
    const queue = new BoundedFifoQueue<string>(5, new VirtualClock());
    queue.offer(1, "a");
    queue.offer(2, "b");
    queue.offer(3, "c");

    expect(queue.remove(2)).toBe("b");
    expect(queue.remove(2)).toBeUndefined();
    expect(queue.has(2)).toBe(false);
    expect(queue.take().next).toBe("a");
    expect(queue.take().next).toBe("c");
  });

  it("keeps a valid list when the first and last items are removed", () => {
    const queue = new BoundedFifoQueue<string>(5, new VirtualClock());
    queue.offer(1, "a");
    queue.offer(2, "b");
    queue.offer(3, "c");
    queue.remove(1);
    queue.remove(3);
    queue.offer(4, "d");

    expect(queue.take().next).toBe("b");
    expect(queue.take().next).toBe("d");
  });

  it("measures the mean and the peak length over virtual time", () => {
    const clock = new VirtualClock();
    const queue = new BoundedFifoQueue<string>(5, clock);
    queue.offer(1, "a"); // 1 from 0 to 10
    clock.advanceTo(10);
    queue.offer(2, "b"); // 2 from 10 to 20
    clock.advanceTo(20);

    expect(queue.meanLength()).toBeCloseTo(1.5, 12);
    expect(queue.peakLength).toBe(2);
  });

  it("refuses a key that is already waiting and an invalid capacity", () => {
    const queue = new BoundedFifoQueue<string>(5, new VirtualClock());
    queue.offer(1, "a");

    expect(() => queue.offer(1, "again")).toThrow(ExecutionError);
    expect(() => new BoundedFifoQueue<string>(-1, new VirtualClock())).toThrow(ExecutionError);
    expect(() => new BoundedFifoQueue<string>(1.5, new VirtualClock())).toThrow(ExecutionError);
  });

  it("never holds more than its capacity and keeps arrival order", () => {
    const operations = fc.array(fc.constantFrom("offer", "take"), { maxLength: 100 });

    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5 }), operations, (capacity, steps) => {
        const queue = new BoundedFifoQueue<number>(capacity, new VirtualClock());
        const accepted: number[] = [];
        let key = 0;
        for (const step of steps) {
          if (step === "offer") {
            key += 1;
            if (queue.offer(key, key) === "queued") {
              accepted.push(key);
            }
          } else {
            const { next } = queue.take();
            expect(next).toBe(accepted.shift());
          }
          expect(queue.length).toBeLessThanOrEqual(capacity);
          expect(queue.length).toBe(accepted.length);
        }
      }),
    );
  });
});
