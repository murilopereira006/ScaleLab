import { describe, expect, it } from "vitest";
import { LookupRateEstimator } from "./lookup-rate-estimator";

function feed(estimator: LookupRateEstimator, ratePerSecond: number, fromMs: number, toMs: number) {
  for (let time = fromMs; time < toMs; time += 1000 / ratePerSecond) {
    estimator.record(time);
  }
}

describe("LookupRateEstimator", () => {
  it("finds the rate of a steady stream", () => {
    const estimator = new LookupRateEstimator();
    feed(estimator, 200, 0, 5000);

    expect(estimator.perSecond(5000)).toBeGreaterThan(190);
    expect(estimator.perSecond(5000)).toBeLessThan(210);
  });

  it("follows a change in the rate within a couple of seconds", () => {
    const estimator = new LookupRateEstimator();
    feed(estimator, 100, 0, 3000);
    feed(estimator, 400, 3000, 6000);

    expect(estimator.perSecond(6000)).toBeGreaterThan(380);
  });

  it("goes to zero when the lookups stop", () => {
    const estimator = new LookupRateEstimator();
    feed(estimator, 100, 0, 2000);

    expect(estimator.perSecond(10_000)).toBe(0);
  });

  it("does not spike with the first few lookups", () => {
    const estimator = new LookupRateEstimator();
    estimator.record(1);
    estimator.record(2);

    expect(estimator.perSecond(3)).toBeLessThanOrEqual(4);
  });
});
