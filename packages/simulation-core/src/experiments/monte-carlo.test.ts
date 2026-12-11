import { describe, expect, it } from "vitest";
import type { SimulationInput } from "../contracts";
import { RandomStream } from "../random";
import { collectMetric, deriveSeeds, runMonteCarlo, summarizeSamples } from "./monte-carlo";

const input = { seed: 7 } as unknown as SimulationInput;
/** A stand-in engine: a number that depends on the seed alone. */
const engine = (given: SimulationInput) => new RandomStream(given.seed, "x").nextFloat();

describe("deriveSeeds", () => {
  it("gives distinct seeds that are valid for a run", () => {
    const seeds = deriveSeeds(1, 500);

    expect(new Set(seeds).size).toBe(500);
    expect(seeds.every((seed) => Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32)).toBe(true);
  });

  it("gives the same seeds for the same base, and others for another base", () => {
    expect(deriveSeeds(5, 10)).toEqual(deriveSeeds(5, 10));
    expect(deriveSeeds(5, 10)).not.toEqual(deriveSeeds(6, 10));
  });

  it("starts the same way however many are asked for", () => {
    expect(deriveSeeds(3, 20).slice(0, 5)).toEqual(deriveSeeds(3, 5));
  });
});

describe("runMonteCarlo", () => {
  it("runs the engine once per seed, in order, changing nothing but the seed", () => {
    const seen: number[] = [];
    const experiment = runMonteCarlo(
      { ...input, warmupMs: 5 },
      (given) => {
        seen.push(given.seed);
        return given.warmupMs;
      },
      { runs: 4 },
    );

    expect(seen).toEqual(experiment.seeds);
    expect(experiment.results).toEqual([5, 5, 5, 5]);
    expect(experiment.baseSeed).toBe(7);
  });

  it("repeats exactly: the same experiment gives the same results", () => {
    expect(runMonteCarlo(input, engine, { runs: 20 })).toEqual(
      runMonteCarlo(input, engine, { runs: 20 }),
    );
  });

  it("uses the base seed it is given", () => {
    const a = runMonteCarlo(input, engine, { runs: 5, baseSeed: 100 });
    const b = runMonteCarlo(input, engine, { runs: 5, baseSeed: 101 });

    expect(a.seeds).toEqual(deriveSeeds(100, 5));
    expect(a.results).not.toEqual(b.results);
  });

  it("refuses a number of runs that makes no sense", () => {
    for (const runs of [0, -1, 1.5, 1_000_000]) {
      expect(() => runMonteCarlo(input, engine, { runs })).toThrow(RangeError);
    }
  });
});

describe("summarizeSamples", () => {
  it("gives the mean, the spread and the extremes", () => {
    const summary = summarizeSamples([2, 4, 4, 4, 5, 5, 7, 9]);

    expect(summary.count).toBe(8);
    expect(summary.mean).toBe(5);
    expect(summary.variance).toBeCloseTo(32 / 7, 12);
    expect(summary.standardDeviation).toBeCloseTo(Math.sqrt(32 / 7), 12);
    expect([summary.min, summary.max]).toEqual([2, 9]);
  });

  it("has no spread for a single value, and refuses nothing at all", () => {
    expect(summarizeSamples([3]).variance).toBe(0);
    expect(() => summarizeSamples([])).toThrow(RangeError);
  });

  it("works on a figure picked from each run", () => {
    const experiment = runMonteCarlo(input, (given) => ({ value: given.seed % 10 }), { runs: 50 });

    expect(summarizeSamples(collectMetric(experiment, (result) => result.value)).count).toBe(50);
  });
});
