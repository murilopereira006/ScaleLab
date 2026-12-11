import { describe, expect, it } from "vitest";
import { RandomStream } from "../random";
import {
  closedPopulationSchema,
  closedThroughputPerSecond,
  sampleThinkTimeMs,
} from "./closed-population";

describe("closed population", () => {
  it("needs a positive whole number of users and a think time that is not negative", () => {
    expect(closedPopulationSchema.safeParse({ users: 10, thinkTimeMs: 0 }).success).toBe(true);
    for (const invalid of [
      { users: 0, thinkTimeMs: 1 },
      { users: 2.5, thinkTimeMs: 1 },
      { users: 1, thinkTimeMs: -1 },
    ]) {
      expect(closedPopulationSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it("thinks for the mean time on average, and not at all when the mean is zero", () => {
    const stream = new RandomStream(5, "think");
    let sum = 0;
    for (let index = 0; index < 100_000; index += 1) {
      sum += sampleThinkTimeMs(2000, stream);
    }

    expect(Math.abs(sum / 100_000 - 2000)).toBeLessThan(30);
    expect(sampleThinkTimeMs(0, stream)).toBe(0);
  });

  it("follows the interactive response time law", () => {
    expect(closedThroughputPerSecond({ users: 100, thinkTimeMs: 900 }, 100)).toBeCloseTo(100, 9);
    expect(closedThroughputPerSecond({ users: 50, thinkTimeMs: 0 }, 0)).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});
