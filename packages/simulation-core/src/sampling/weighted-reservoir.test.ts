import { describe, expect, it } from "vitest";
import { RandomStream } from "../random";
import { WeightedReservoir } from "./weighted-reservoir";

describe("WeightedReservoir", () => {
  it("keeps everything while there is room", () => {
    const reservoir = new WeightedReservoir<string>(5, new RandomStream(1, "s"));
    reservoir.offer("a", 1);
    reservoir.offer("b", 2);

    expect(
      reservoir
        .samples()
        .map((sample) => sample.item)
        .sort(),
    ).toEqual(["a", "b"]);
    expect(reservoir.seen).toBe(2);
  });

  it("never keeps more than its capacity, however long the stream", () => {
    const reservoir = new WeightedReservoir<number>(10, new RandomStream(2, "s"));
    for (let index = 0; index < 5000; index += 1) {
      reservoir.offer(index, 1 + (index % 7));
    }

    expect(reservoir.samples()).toHaveLength(10);
    expect(reservoir.seen).toBe(5000);
  });

  it("keeps an item with a probability proportional to its weight when it keeps one", () => {
    const wins = { heavy: 0, light: 0 };
    const trials = 20_000;
    for (let trial = 0; trial < trials; trial += 1) {
      const reservoir = new WeightedReservoir<string>(1, new RandomStream(trial, "trial"));
      reservoir.offer("light", 1);
      reservoir.offer("heavy", 3);
      wins[reservoir.samples()[0]?.item === "heavy" ? "heavy" : "light"] += 1;
    }

    // Three times the weight, three quarters of the time; the standard error is about 0.003.
    expect(Math.abs(wins.heavy / trials - 0.75)).toBeLessThan(0.02);
  });

  it("ignores items whose weight is not a positive number", () => {
    const reservoir = new WeightedReservoir<string>(3, new RandomStream(3, "s"));
    for (const weight of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      reservoir.offer("bad", weight);
    }

    expect(reservoir.samples()).toEqual([]);
    expect(reservoir.seen).toBe(4);
  });

  it("gives the same sample for the same stream", () => {
    const sample = () => {
      const reservoir = new WeightedReservoir<number>(4, new RandomStream(9, "same"));
      for (let index = 0; index < 100; index += 1) {
        reservoir.offer(index, index + 1);
      }
      return reservoir.samples();
    };

    expect(sample()).toEqual(sample());
  });

  it("needs a positive whole capacity", () => {
    for (const capacity of [0, -1, 1.5]) {
      expect(() => new WeightedReservoir<number>(capacity, new RandomStream(1, "s"))).toThrow(
        RangeError,
      );
    }
  });
});
