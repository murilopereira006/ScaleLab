import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { VirtualClock } from "../clock/virtual-clock";
import { EventScheduler } from "../scheduler/event-scheduler";
import { ProcessorSharingPool } from "./processor-sharing-pool";

/** A pool driven by a real scheduler, recording when each task finishes. */
function setup(capacity: number) {
  const clock = new VirtualClock();
  const scheduler = new EventScheduler({ clock });
  const finishedAt = new Map<number, number>();
  const pool: ProcessorSharingPool = new ProcessorSharingPool(capacity, clock, {
    scheduleWakeUp: (delayMs) =>
      scheduler.scheduleAfter(delayMs, { type: "pool-complete", poolId: "h" }),
    cancelWakeUp: (token) => {
      scheduler.cancel(token);
    },
    onComplete: (taskId) => finishedAt.set(taskId, clock.now()),
  });
  const run = () =>
    scheduler.run((event) => {
      if (event.type === "pool-complete") {
        pool.wake();
      }
    });
  return { clock, scheduler, pool, finishedAt, run };
}

describe("ProcessorSharingPool", () => {
  it("lets a lone task run at full speed", () => {
    const { pool, finishedAt, run } = setup(1);
    pool.start(1, 10);

    run();

    expect(finishedAt.get(1)).toBeCloseTo(10, 9);
  });

  it("shares the capacity among tasks that run together", () => {
    const { pool, finishedAt, run } = setup(1);
    pool.start(1, 10);
    pool.start(2, 10);

    run();

    expect(finishedAt.get(1)).toBeCloseTo(20, 9);
    expect(finishedAt.get(2)).toBeCloseTo(20, 9);
  });

  it("slows the running tasks when another arrives, and speeds them up when one ends", () => {
    const { clock, scheduler, pool, finishedAt, run } = setup(1);
    pool.start(1, 10);
    scheduler.scheduleAt(5, { type: "request-arrival", sourceIndex: 0, epoch: 0 });
    scheduler.run((event) => {
      if (event.type === "request-arrival") {
        pool.start(2, 10);
      } else if (event.type === "pool-complete") {
        pool.wake();
      }
    }, 5);
    expect(clock.now()).toBe(5);

    run();

    // Task 1 has 5 ms left at 5 ms and then runs at half speed: it ends at 15 ms. Task 2 has
    // done 5 of its 10 ms by then and finishes alone at full speed, at 20 ms.
    expect(finishedAt.get(1)).toBeCloseTo(15, 9);
    expect(finishedAt.get(2)).toBeCloseTo(20, 9);
  });

  it("does not slow tasks while there are fewer than the capacity", () => {
    const { pool, finishedAt, run } = setup(4);
    pool.start(1, 10);
    pool.start(2, 10);
    pool.start(3, 10);

    run();

    for (const task of [1, 2, 3]) {
      expect(finishedAt.get(task)).toBeCloseTo(10, 9);
    }
  });

  it("slows everyone by capacity over tasks when contended", () => {
    const { pool, finishedAt, run } = setup(2);
    for (const task of [1, 2, 3, 4]) {
      pool.start(task, 10);
    }

    run();

    expect(finishedAt.get(1)).toBeCloseTo(20, 9);
  });

  it("does not finish a cancelled task and gives its share to the others", () => {
    const { pool, finishedAt, run } = setup(1);
    pool.start(1, 10);
    pool.start(2, 10);

    expect(pool.cancel(2)).toBe(true);
    expect(pool.cancel(2)).toBe(false);
    run();

    expect(finishedAt.has(2)).toBe(false);
    expect(finishedAt.get(1)).toBeCloseTo(10, 9);
  });

  it("measures how many tasks were running", () => {
    const { clock, pool, run } = setup(1);
    pool.start(1, 10);
    pool.start(2, 10);
    run();

    // Two tasks for 20 ms.
    expect(pool.meanRunning()).toBeCloseTo(2, 9);
    expect(pool.peakRunning).toBe(2);
    expect(clock.now()).toBeCloseTo(20, 9);
  });

  it("is work conserving: with capacity 1 everything ends when the total work is done", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 500 }), { minLength: 1, maxLength: 30 }),
        (works) => {
          const { pool, finishedAt, run } = setup(1);
          works.forEach((work, index) => {
            pool.start(index, work);
          });
          run();

          const last = Math.max(...finishedAt.values());
          expect(finishedAt.size).toBe(works.length);
          expect(last).toBeCloseTo(
            works.reduce((sum, work) => sum + work, 0),
            6,
          );
        },
      ),
    );
  });

  it("rejects an invalid capacity and a repeated task", () => {
    expect(() => setup(0)).toThrow();
    const { pool } = setup(1);
    pool.start(1, 1);

    expect(() => {
      pool.start(1, 1);
    }).toThrow();
  });
});
