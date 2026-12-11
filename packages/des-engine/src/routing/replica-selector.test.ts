import { describe, expect, it } from "vitest";
import { RoundRobinSelector, type ReplicaCandidate } from "./replica-selector";

const all = (size: number): ReplicaCandidate[] =>
  Array.from({ length: size }, (_, index) => ({ index, weight: 1, load: 0 }));

describe("RoundRobinSelector", () => {
  it("visits every replica in turn", () => {
    const selector = new RoundRobinSelector(3);

    expect([1, 2, 3, 4, 5, 6, 7].map(() => selector.select(all(3)))).toEqual([0, 1, 2, 0, 1, 2, 0]);
  });

  it("skips replicas that cannot be used and keeps its place", () => {
    const selector = new RoundRobinSelector(4);
    const withoutOne = all(4).filter((candidate) => candidate.index !== 1);

    expect([1, 2, 3, 4].map(() => selector.select(withoutOne))).toEqual([0, 2, 3, 0]);
    expect(selector.select(all(4))).toBe(1);
  });

  it("has nothing to choose when no replica can be used", () => {
    expect(new RoundRobinSelector(2).select([])).toBeUndefined();
  });
});
