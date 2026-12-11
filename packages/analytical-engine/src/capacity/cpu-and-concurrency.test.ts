import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { calculateConcurrencyDemand, calculateCpuDemand } from "./index";

describe("demand", () => {
  it("expresses CPU demand in cores", () => {
    expect(calculateCpuDemand(200, 5)).toBe(1);
  });

  it("applies Little's law to slots: waiting for a dependency still holds a slot", () => {
    // 100 requests per second, each holding a slot for 250 ms, keep 25 slots busy on average.
    expect(calculateConcurrencyDemand(100, 250)).toBe(25);
  });

  it("scales linearly with the arrival rate", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.001, max: 1e5, noNaN: true }),
        fc.double({ min: 0.001, max: 1e3, noNaN: true }),
        fc.double({ min: 1.1, max: 10, noNaN: true }),
        (rate, timeMs, factor) => {
          expect(calculateCpuDemand(rate * factor, timeMs)).toBeCloseTo(
            calculateCpuDemand(rate, timeMs) * factor,
            6,
          );
          expect(calculateConcurrencyDemand(rate * factor, timeMs)).toBeCloseTo(
            calculateConcurrencyDemand(rate, timeMs) * factor,
            6,
          );
        },
      ),
    );
  });
});
