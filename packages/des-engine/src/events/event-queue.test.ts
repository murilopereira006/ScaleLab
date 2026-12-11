import { ExecutionError } from "@scalelab/simulation-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EventQueue } from "./event-queue";

function drain<T>(queue: EventQueue<T>): T[] {
  const payloads: T[] = [];
  for (let entry = queue.pop(); entry !== undefined; entry = queue.pop()) {
    payloads.push(entry.payload);
  }
  return payloads;
}

describe("EventQueue", () => {
  it("pops entries in time order", () => {
    const queue = new EventQueue<string>();
    queue.push({ timeMs: 30, priority: 0, payload: "c" });
    queue.push({ timeMs: 10, priority: 0, payload: "a" });
    queue.push({ timeMs: 20, priority: 0, payload: "b" });

    expect(queue.peek()?.payload).toBe("a");
    expect(drain(queue)).toEqual(["a", "b", "c"]);
    expect(queue.isEmpty()).toBe(true);
  });

  it("breaks ties by priority and then by insertion order", () => {
    const queue = new EventQueue<string>();
    queue.push({ timeMs: 5, priority: 2, payload: "late-priority" });
    queue.push({ timeMs: 5, priority: 1, payload: "first-of-1" });
    queue.push({ timeMs: 5, priority: 1, payload: "second-of-1" });
    queue.push({ timeMs: 5, priority: 0, payload: "urgent" });

    expect(drain(queue)).toEqual(["urgent", "first-of-1", "second-of-1", "late-priority"]);
  });

  it("adds without a description of the entry, and numbers the entries in order", () => {
    const queue = new EventQueue<string>();

    expect(queue.pushAt(5, 0, "a")).toBe(0);
    expect(queue.pushAt(5, 0, "b")).toBe(1);
    queue.push({ timeMs: 1, priority: 0, payload: "first" });

    expect(queue.pop()).toMatchObject({ payload: "first", sequence: 2 });
    expect(queue.pop()).toMatchObject({ payload: "a", sequence: 0 });
    expect(queue.pop()).toMatchObject({ payload: "b", sequence: 1 });
  });

  it("returns undefined when empty and tracks its size", () => {
    const queue = new EventQueue<number>();

    expect(queue.pop()).toBeUndefined();
    expect(queue.peek()).toBeUndefined();
    queue.push({ timeMs: 1, priority: 0, payload: 1 });
    expect(queue.size).toBe(1);
  });

  it("rejects an order that is not finite", () => {
    const queue = new EventQueue<number>();

    expect(() => {
      queue.push({ timeMs: Number.NaN, priority: 0, payload: 1 });
    }).toThrow(ExecutionError);
    expect(() => {
      queue.push({ timeMs: 1, priority: Number.POSITIVE_INFINITY, payload: 1 });
    }).toThrow(ExecutionError);
    expect(queue.size).toBe(0);
  });

  it("pops exactly what a stable sort by (time, priority) would give", () => {
    const entries = fc.array(
      fc.record({
        timeMs: fc.integer({ min: 0, max: 20 }),
        priority: fc.integer({ min: 0, max: 3 }),
      }),
      { maxLength: 200 },
    );

    fc.assert(
      fc.property(entries, (items) => {
        const queue = new EventQueue<number>();
        items.forEach((item, index) => {
          queue.push({ ...item, payload: index });
        });
        const expected = items
          .map((item, index) => ({ ...item, index }))
          .sort((a, b) => a.timeMs - b.timeMs || a.priority - b.priority || a.index - b.index)
          .map((item) => item.index);

        expect(drain(queue)).toEqual(expected);
      }),
    );
  });
});
