import { describe, expect, it } from "vitest";
import { calculateRequestEfficiency, requestsOfPeriod } from "./cost-per-request";

describe("cost per successful request", () => {
  it("divides the cost by the requests that were answered, and by the million", () => {
    const result = calculateRequestEfficiency({
      totalCost: 500,
      arrivedRequests: 1_000_000,
      successfulRequests: 1_000_000,
    });

    expect(result.costPerSuccessfulRequest).toBeCloseTo(0.0005, 12);
    expect(result.costPerMillionSuccessfulRequests).toBeCloseTo(500, 9);
    expect(result.successRatio).toBe(1);
    expect(result.costOfUnsuccessfulRequests).toBe(0);
  });

  it("charges the failures to the successes: the same bill over fewer answers costs more for each", () => {
    const healthy = calculateRequestEfficiency({
      totalCost: 100,
      arrivedRequests: 1000,
      successfulRequests: 1000,
    });
    const failing = calculateRequestEfficiency({
      totalCost: 100,
      arrivedRequests: 1000,
      successfulRequests: 800,
    });

    expect(failing.costPerSuccessfulRequest ?? 0).toBeCloseTo(
      (healthy.costPerSuccessfulRequest ?? 0) * 1.25,
      12,
    );
    expect(failing.successRatio).toBeCloseTo(0.8, 12);
    expect(failing.costOfUnsuccessfulRequests).toBeCloseTo(20, 9);
  });

  it("has no cost per request when nothing was answered, and no ratio when nothing arrived", () => {
    const none = calculateRequestEfficiency({
      totalCost: 50,
      arrivedRequests: 10,
      successfulRequests: 0,
    });
    expect(none.costPerSuccessfulRequest).toBeNull();
    expect(none.costPerMillionSuccessfulRequests).toBeNull();
    expect(none.costOfUnsuccessfulRequests).toBeCloseTo(50, 9);

    const idle = calculateRequestEfficiency({
      totalCost: 50,
      arrivedRequests: 0,
      successfulRequests: 0,
    });
    expect(idle.successRatio).toBeNull();
    expect(idle.costOfUnsuccessfulRequests).toBeNull();
  });

  it("refuses more successes than arrivals, or a negative number", () => {
    expect(() =>
      calculateRequestEfficiency({ totalCost: 1, arrivedRequests: 5, successfulRequests: 6 }),
    ).toThrow(RangeError);
    expect(() =>
      calculateRequestEfficiency({ totalCost: 1, arrivedRequests: 5, successfulRequests: -1 }),
    ).toThrow(RangeError);
  });

  it("turns the rates of a run into the requests of a period, never answering more than arrives", () => {
    expect(requestsOfPeriod(100, 90, 1)).toEqual({
      arrivedRequests: 360_000,
      successfulRequests: 324_000,
    });
    expect(requestsOfPeriod(100, 120, 1).successfulRequests).toBe(360_000);
  });
});
