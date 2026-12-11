import { describe, expect, it } from "vitest";
import {
  LeastConnectionsSelector,
  RoundRobinSelector,
  WeightedSelector,
  type ReplicaCandidate,
} from "./replica-selector";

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

describe("LeastConnectionsSelector", () => {
  const loads = (...values: number[]): ReplicaCandidate[] =>
    values.map((load, index) => ({ index, weight: 1, load }));

  it("picks the replica with the fewest calls in progress", () => {
    expect(new LeastConnectionsSelector(3).select(loads(5, 2, 9))).toBe(1);
    expect(new LeastConnectionsSelector(3).select(loads(0, 4, 0).slice(1))).toBe(2);
  });

  it("shares out replicas with equal load in turn", () => {
    const selector = new LeastConnectionsSelector(3);

    expect([1, 2, 3, 4].map(() => selector.select(loads(1, 1, 1)))).toEqual([0, 1, 2, 0]);
  });

  it("has nothing to choose when no replica can be used", () => {
    expect(new LeastConnectionsSelector(2).select([])).toBeUndefined();
  });
});

describe("WeightedSelector", () => {
  const weights = (...values: number[]): ReplicaCandidate[] =>
    values.map((weight, index) => ({ index, weight, load: 0 }));

  it("gives each replica its share over a cycle", () => {
    const selector = new WeightedSelector();
    const counts = [0, 0, 0];
    for (let turn = 0; turn < 900; turn += 1) {
      const chosen = selector.select(weights(5, 1, 3));
      if (chosen !== undefined) {
        counts[chosen] = (counts[chosen] ?? 0) + 1;
      }
    }

    expect(counts).toEqual([500, 100, 300]);
  });

  it("spreads a heavy replica out instead of choosing it in a row", () => {
    const selector = new WeightedSelector();
    const order = Array.from({ length: 9 }, () => selector.select(weights(5, 1, 3)));

    expect(order.slice(0, 3)).not.toEqual([0, 0, 0]);
    expect(order.filter((chosen) => chosen === 0)).toHaveLength(5);
  });

  it("shares among the replicas that can be used, by their weights", () => {
    const selector = new WeightedSelector();
    const usable = weights(1, 2, 1).filter((candidate) => candidate.index !== 1);

    expect([1, 2, 3, 4].map(() => selector.select(usable))).toEqual([0, 2, 0, 2]);
  });

  it("has nothing to choose when no replica can be used", () => {
    expect(new WeightedSelector().select([])).toBeUndefined();
  });
});
