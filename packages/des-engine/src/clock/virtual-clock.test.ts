import { ExecutionError } from "@scalelab/simulation-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { VirtualClock } from "./virtual-clock";

describe("VirtualClock", () => {
  it("starts at zero unless told otherwise", () => {
    expect(new VirtualClock().now()).toBe(0);
    expect(new VirtualClock(250).now()).toBe(250);
  });

  it("moves forward and allows several events at the same instant", () => {
    const clock = new VirtualClock();

    clock.advanceTo(10);
    clock.advanceTo(10);
    clock.advanceTo(10.5);

    expect(clock.now()).toBe(10.5);
  });

  it("refuses to move into the past and keeps its time", () => {
    const clock = new VirtualClock(100);

    expect(() => {
      clock.advanceTo(99.999);
    }).toThrow(ExecutionError);
    expect(clock.now()).toBe(100);
  });

  it("rejects times that are not finite or are negative", () => {
    const clock = new VirtualClock();

    for (const time of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(() => {
        clock.advanceTo(time);
      }).toThrow(ExecutionError);
      expect(() => new VirtualClock(time)).toThrow(ExecutionError);
    }
  });

  it("says whether an event can still be scheduled", () => {
    const clock = new VirtualClock(5);

    expect(clock.canSchedule(5)).toBe(true);
    expect(clock.canSchedule(6)).toBe(true);
    expect(clock.canSchedule(4.9)).toBe(false);
    expect(clock.canSchedule(Number.NaN)).toBe(false);
    expect(clock.canSchedule(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it("never goes backwards for any sequence of advances", () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 1e9, noNaN: true })), (times) => {
        const clock = new VirtualClock();
        let previous = 0;
        for (const time of times) {
          if (clock.canSchedule(time)) {
            clock.advanceTo(time);
          }
          expect(clock.now()).toBeGreaterThanOrEqual(previous);
          previous = clock.now();
        }
      }),
    );
  });
});
