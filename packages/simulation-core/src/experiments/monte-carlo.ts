import { RandomStreams } from "../random";
import type { SimulationInput } from "../contracts";

/** The most runs one experiment may have. */
export const MAX_MONTE_CARLO_RUNS = 100_000;

export interface MonteCarloOptions {
  /** How many times the run is repeated, each with a seed of its own. */
  readonly runs: number;
  /** The seed the others come from. Default: the seed of the input. */
  readonly baseSeed?: number;
}

/** The runs of an experiment, in the order they were made. */
export interface MonteCarloExperiment<TResult> {
  readonly baseSeed: number;
  readonly seeds: readonly number[];
  readonly results: readonly TResult[];
}

const UINT32_MODULUS = 4_294_967_296;

/**
 * Seeds for the runs of an experiment: distinct, as good as independent, and always the same for
 * the same base seed, so repeating an experiment gives the same figures.
 */
export function deriveSeeds(baseSeed: number, count: number): number[] {
  const stream = new RandomStreams(baseSeed).stream("monte-carlo");
  const seeds = new Set<number>();
  while (seeds.size < count) {
    seeds.add(stream.nextUint32() % UINT32_MODULUS);
  }
  return [...seeds];
}

/**
 * Repeats a run with different seeds. The run is any engine: a function from an input to what it
 * produces. The input is the same except for the seed, so the differences between the results
 * are the effect of chance alone.
 */
export function runMonteCarlo<TResult>(
  input: SimulationInput,
  runOnce: (input: SimulationInput) => TResult,
  options: MonteCarloOptions,
): MonteCarloExperiment<TResult> {
  if (!Number.isInteger(options.runs) || options.runs < 1 || options.runs > MAX_MONTE_CARLO_RUNS) {
    throw new RangeError(
      `The number of runs must be a whole number from 1 to ${MAX_MONTE_CARLO_RUNS} (got ${options.runs}).`,
    );
  }
  const baseSeed = options.baseSeed ?? input.seed;
  const seeds = deriveSeeds(baseSeed, options.runs);
  return {
    baseSeed,
    seeds,
    results: seeds.map((seed) => runOnce({ ...input, seed })),
  };
}

/** One figure from each run of an experiment. */
export function collectMetric<TResult>(
  experiment: MonteCarloExperiment<TResult>,
  pick: (result: TResult) => number,
): number[] {
  return experiment.results.map(pick);
}

export interface SampleSummary {
  readonly count: number;
  readonly mean: number;
  /** Variance of the sample (divided by n - 1); zero for a single value. */
  readonly variance: number;
  readonly standardDeviation: number;
  readonly min: number;
  readonly max: number;
}

export function summarizeSamples(values: readonly number[]): SampleSummary {
  if (values.length === 0) {
    throw new RangeError("There is nothing to summarize.");
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.length === 1
      ? 0
      : values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return {
    count: values.length,
    mean,
    variance,
    standardDeviation: Math.sqrt(variance),
    min: values.reduce((low, value) => Math.min(low, value), Number.POSITIVE_INFINITY),
    max: values.reduce((high, value) => Math.max(high, value), Number.NEGATIVE_INFINITY),
  };
}
