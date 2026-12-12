import { ExecutionError } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { VirtualClock } from "../clock/virtual-clock";
import type { SimulationEvent } from "../events/simulation-events";
import { EventScheduler } from "./event-scheduler";

const arrival = (sourceIndex: number): SimulationEvent => ({
  type: "request-arrival",
  sourceIndex,
  epoch: 0,
});
const cpuDone = (callId: number): SimulationEvent => ({ type: "cpu-complete", callId });

function setup(maxEvents?: number) {
  const clock = new VirtualClock();
  const scheduler = new EventScheduler(maxEvents === undefined ? { clock } : { clock, maxEvents });
  return { clock, scheduler };
}

describe("EventScheduler", () => {
  it("dispatches events in time order and moves the clock to each", () => {
    const { clock, scheduler } = setup();
    scheduler.scheduleAt(30, arrival(3));
    scheduler.scheduleAt(10, arrival(1));
    scheduler.scheduleAfter(20, arrival(2));
    const seen: [number, SimulationEvent][] = [];

    scheduler.run((event) => seen.push([clock.now(), event]));

    expect(seen).toEqual([
      [10, arrival(1)],
      [20, arrival(2)],
      [30, arrival(3)],
    ]);
    expect(scheduler.dispatchedCount).toBe(3);
  });

  it("dispatches work that finishes before an arrival at the same instant", () => {
    const { scheduler } = setup();
    scheduler.scheduleAt(5, arrival(0));
    scheduler.scheduleAt(5, cpuDone(7));
    const types: string[] = [];

    scheduler.run((event) => types.push(event.type));

    expect(types).toEqual(["cpu-complete", "request-arrival"]);
  });

  it("lets a handler schedule more events, including at the current instant", () => {
    const { clock, scheduler } = setup();
    scheduler.scheduleAt(1, arrival(0));
    const times: number[] = [];

    scheduler.run((event) => {
      times.push(clock.now());
      if (event.type === "request-arrival") {
        scheduler.scheduleAfter(0, cpuDone(1));
        scheduler.scheduleAfter(4, cpuDone(2));
      }
    });

    expect(times).toEqual([1, 1, 5]);
  });

  it("refuses to schedule in the past", () => {
    const { clock, scheduler } = setup();
    clock.advanceTo(10);

    expect(() => scheduler.scheduleAt(9, arrival(0))).toThrow(ExecutionError);
    expect(() => scheduler.scheduleAfter(-1, arrival(0))).toThrow(ExecutionError);
  });

  it("does not dispatch a cancelled event", () => {
    const { scheduler } = setup();
    const doomed = scheduler.scheduleAt(1, cpuDone(1));
    scheduler.scheduleAt(2, cpuDone(2));

    expect(scheduler.cancel(doomed)).toBe(true);
    expect(scheduler.cancel(doomed)).toBe(false);
    expect(scheduler.pendingCount).toBe(1);

    const calls: number[] = [];
    scheduler.run((event) => {
      if (event.type === "cpu-complete") {
        calls.push(event.callId);
      }
    });
    expect(calls).toEqual([2]);
  });

  it("cannot cancel an event that already happened", () => {
    const { scheduler } = setup();
    const handle = scheduler.scheduleAt(1, cpuDone(1));
    scheduler.run(() => undefined);

    expect(scheduler.cancel(handle)).toBe(false);
  });

  it("peeks past cancelled events", () => {
    const { scheduler } = setup();
    const first = scheduler.scheduleAt(1, cpuDone(1));
    scheduler.scheduleAt(8, cpuDone(2));
    scheduler.cancel(first);

    expect(scheduler.peekTime()).toBe(8);
  });

  it("stops at a time limit and leaves later events scheduled", () => {
    const { clock, scheduler } = setup();
    scheduler.scheduleAt(1, cpuDone(1));
    scheduler.scheduleAt(10, cpuDone(2));

    expect(scheduler.run(() => undefined, 5)).toBe(1);
    expect(clock.now()).toBe(1);
    expect(scheduler.pendingCount).toBe(1);
    expect(scheduler.run(() => undefined)).toBe(1);
  });

  it("fails when the run exceeds its event budget", () => {
    const { scheduler } = setup(3);
    const loop = (event: SimulationEvent): void => {
      if (event.type === "request-arrival") {
        scheduler.scheduleAfter(1, arrival(event.sourceIndex));
      }
    };
    scheduler.scheduleAt(0, arrival(0));

    expect(() => scheduler.run(loop)).toThrow(/3 events/);
    expect(scheduler.dispatchedCount).toBe(3);
  });

  it("reports that there was nothing to step", () => {
    const { scheduler } = setup();

    expect(scheduler.step(() => undefined)).toBe(false);
  });
});
