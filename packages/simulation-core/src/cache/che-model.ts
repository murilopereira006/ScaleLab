import { buildZipfPopularity, type PopularityClass } from "./popularity";

/** What the cache hit ratio model needs to know about a cache and its traffic. */
export interface CacheModelInput {
  readonly keyspaceSize: number;
  /** Zipf exponent of key popularity. Zero means every key is equally popular. */
  readonly zipfExponent: number;
  /** Number of items that fit in the cache's memory. */
  readonly itemCapacity: number;
  /** Time an idle item survives, in seconds, or null when items never expire. */
  readonly ttlSeconds: number | null;
  /** Lookups per second reaching the cache. */
  readonly lookupRatePerSecond: number;
}

export interface CacheModelResult {
  /** Fraction of lookups answered by the cache in steady state. */
  readonly hitRatio: number;
  /**
   * How long an item stays in the cache without being requested again, in seconds
   * (Che's characteristic time, capped by the TTL). Infinity when nothing is ever evicted.
   */
  readonly residenceTimeSeconds: number;
  /** Expected number of items held in steady state. */
  readonly occupancyItems: number;
  /** True when every key fits and none expires, so after warm-up every lookup hits. */
  readonly holdsWholeKeyspace: boolean;
}

const MAX_DOUBLING_STEPS = 400;
const BISECTION_STEPS = 120;

/**
 * Fraction of lookups that find their item when every item stays `residence` seconds after its
 * last use: the sum, over the popularity classes, of the chance of asking for a key of the class
 * times the chance that such a key was asked for within the residence time.
 */
export function calculateHitRatioAtResidence(
  classes: readonly PopularityClass[],
  lookupRatePerSecond: number,
  residenceSeconds: number,
): number {
  return hitProbabilitySum(classes, lookupRatePerSecond, residenceSeconds);
}

/** Expected number of items in the cache when every item stays `residence` seconds after its last use. */
export function calculateOccupancyAtResidence(
  classes: readonly PopularityClass[],
  lookupRatePerSecond: number,
  residenceSeconds: number,
): number {
  return occupancySum(classes, lookupRatePerSecond, residenceSeconds);
}

function hitProbabilitySum(
  classes: readonly PopularityClass[],
  rate: number,
  residence: number,
): number {
  let sum = 0;
  for (const entry of classes) {
    sum += entry.count * entry.probability * (1 - Math.exp(-rate * entry.probability * residence));
  }
  return sum;
}

function occupancySum(
  classes: readonly PopularityClass[],
  rate: number,
  residence: number,
): number {
  let sum = 0;
  for (const entry of classes) {
    sum += entry.count * (1 - Math.exp(-rate * entry.probability * residence));
  }
  return sum;
}

/** Residence time at which the expected number of cached items reaches `itemCapacity`. */
function solveCharacteristicTime(
  classes: readonly PopularityClass[],
  rate: number,
  itemCapacity: number,
): number {
  let upper = 1 / rate;
  for (
    let step = 0;
    step < MAX_DOUBLING_STEPS && occupancySum(classes, rate, upper) < itemCapacity;
    step += 1
  ) {
    upper *= 2;
  }
  let lower = 0;
  for (let step = 0; step < BISECTION_STEPS; step += 1) {
    const middle = (lower + upper) / 2;
    // Once the middle is one of the ends no number lies between them: more steps change nothing.
    if (middle <= lower || middle >= upper) {
      break;
    }
    if (occupancySum(classes, rate, middle) < itemCapacity) {
      lower = middle;
    } else {
      upper = middle;
    }
  }
  return (lower + upper) / 2;
}

/**
 * Hit ratio of an LRU cache under independent requests with Zipf popularity, by Che's
 * approximation, extended with an idle TTL.
 *
 * An item is evicted after `t` seconds without being requested, where `t` is the
 * characteristic time that makes the expected occupancy equal the capacity. A key requested at
 * rate `rate * p` is found in the cache with probability `1 - exp(-rate * p * t)`. When items
 * also expire, the residence time is the smaller of `t` and the TTL.
 */
export function calculateCacheHitRatio(
  input: CacheModelInput,
  popularity?: readonly PopularityClass[],
): CacheModelResult {
  const classes = popularity ?? buildZipfPopularity(input.keyspaceSize, input.zipfExponent);
  const { lookupRatePerSecond: rate, itemCapacity, ttlSeconds } = input;

  if (itemCapacity < 1 || rate <= 0) {
    return { hitRatio: 0, residenceTimeSeconds: 0, occupancyItems: 0, holdsWholeKeyspace: false };
  }

  const holdsAllKeys = itemCapacity >= input.keyspaceSize;
  const evictionTime = holdsAllKeys
    ? Number.POSITIVE_INFINITY
    : solveCharacteristicTime(classes, rate, itemCapacity);
  const residenceTimeSeconds =
    ttlSeconds === null ? evictionTime : Math.min(evictionTime, ttlSeconds);

  if (residenceTimeSeconds === Number.POSITIVE_INFINITY) {
    return {
      hitRatio: 1,
      residenceTimeSeconds,
      occupancyItems: input.keyspaceSize,
      holdsWholeKeyspace: true,
    };
  }
  return {
    hitRatio: hitProbabilitySum(classes, rate, residenceTimeSeconds),
    residenceTimeSeconds,
    occupancyItems: occupancySum(classes, rate, residenceTimeSeconds),
    holdsWholeKeyspace: false,
  };
}

/**
 * Hit ratio `elapsedSeconds` after a cold start. Until the cache fills nothing is evicted, so
 * an item has been cached for as long as the cache has existed: the same formula applies with
 * the elapsed time as residence time, up to the steady-state residence time.
 */
export function calculateCacheHitRatioAfter(
  input: CacheModelInput,
  elapsedSeconds: number,
  popularity?: readonly PopularityClass[],
): number {
  if (elapsedSeconds <= 0 || input.lookupRatePerSecond <= 0 || input.itemCapacity < 1) {
    return 0;
  }
  const classes = popularity ?? buildZipfPopularity(input.keyspaceSize, input.zipfExponent);
  const steady = calculateCacheHitRatio(input, classes);
  const residence = Math.min(elapsedSeconds, steady.residenceTimeSeconds);
  return hitProbabilitySum(classes, input.lookupRatePerSecond, residence);
}

/** Seconds a cold cache needs to reach `fraction` (for example 0.95) of its steady-state hit ratio. */
export function calculateCacheWarmUpSeconds(
  input: CacheModelInput,
  fraction = 0.95,
  popularity?: readonly PopularityClass[],
): number {
  const classes = popularity ?? buildZipfPopularity(input.keyspaceSize, input.zipfExponent);
  const steady = calculateCacheHitRatio(input, classes);
  if (steady.hitRatio === 0) {
    return 0;
  }
  const target = steady.hitRatio * fraction;
  // Solved once for the steady state; each probe below only evaluates the hit ratio sum.
  const hitRatioAt = (elapsedSeconds: number): number =>
    hitProbabilitySum(
      classes,
      input.lookupRatePerSecond,
      Math.min(elapsedSeconds, steady.residenceTimeSeconds),
    );

  let upper = 1 / input.lookupRatePerSecond;
  for (let step = 0; step < MAX_DOUBLING_STEPS && hitRatioAt(upper) < target; step += 1) {
    upper *= 2;
  }
  let lower = 0;
  for (let step = 0; step < BISECTION_STEPS; step += 1) {
    const middle = (lower + upper) / 2;
    if (middle <= lower || middle >= upper) {
      break;
    }
    if (hitRatioAt(middle) < target) {
      lower = middle;
    } else {
      upper = middle;
    }
  }
  return upper;
}
