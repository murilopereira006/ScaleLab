import { describe, expect, it } from "vitest";
import { calculateHeadroom } from "./bottleneck";

describe("calculateHeadroom", () => {
  it("says how much the rate can grow before the bottleneck saturates", () => {
    const headroom = calculateHeadroom(100, { nodeId: "db", resource: "cpu", utilization: 0.25 });

    expect(headroom.factor).toBeCloseTo(4, 12);
    expect(headroom.maxSustainableRatePerSecond).toBeCloseTo(400, 10);
  });

  it("shows no room when the bottleneck is already saturated", () => {
    expect(calculateHeadroom(100, { nodeId: "db", resource: "cpu", utilization: 2 }).factor).toBe(
      0.5,
    );
  });

  it("has nothing to say without load or when the bottleneck is infinite", () => {
    expect(calculateHeadroom(100, null)).toEqual({
      maxSustainableRatePerSecond: null,
      factor: null,
    });
    expect(
      calculateHeadroom(0, { nodeId: "a", resource: "cpu", utilization: 1 }).factor,
    ).toBeNull();
    expect(
      calculateHeadroom(100, {
        nodeId: "a",
        resource: "cpu",
        utilization: Number.POSITIVE_INFINITY,
      }).factor,
    ).toBeNull();
  });
});
