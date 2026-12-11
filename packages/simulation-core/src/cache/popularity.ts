/** A group of keys that share (approximately) the same chance of being requested. */
export interface PopularityClass {
  /** Probability that one request asks for one specific key of this class. */
  readonly probability: number;
  /** Number of keys in the class. */
  readonly count: number;
}

/** Up to this many keys every key is its own class, so the model is exact. */
export const EXACT_POPULARITY_LIMIT = 4000;
const BUCKET_COUNT = 1500;

/** Sum of rank^-exponent for ranks in [first, last], by the midpoint rule on the integers. */
function integrateZipf(first: number, last: number, exponent: number): number {
  const lower = first - 0.5;
  const upper = last + 0.5;
  if (exponent === 1) {
    return Math.log(upper / lower);
  }
  return (upper ** (1 - exponent) - lower ** (1 - exponent)) / (1 - exponent);
}

/**
 * Zipf popularity over `keyspaceSize` keys: the key of rank i is requested with probability
 * proportional to i^-exponent. The most popular keys are kept one by one and the long tail is
 * grouped into narrow geometric buckets, which keeps a million keys cheap to evaluate and the
 * error far below the uncertainty of the exponent itself.
 */
export function buildZipfPopularity(
  keyspaceSize: number,
  exponent: number,
  exactLimit: number = EXACT_POPULARITY_LIMIT,
): PopularityClass[] {
  if (!Number.isInteger(keyspaceSize) || keyspaceSize < 1) {
    throw new RangeError(`keyspaceSize must be a positive integer, received ${keyspaceSize}`);
  }
  if (!(exponent >= 0) || !Number.isFinite(exponent)) {
    throw new RangeError(`exponent must be a non-negative, finite number, received ${exponent}`);
  }

  const weights: { weight: number; count: number }[] = [];
  const exactKeys = Math.min(keyspaceSize, exactLimit);
  for (let rank = 1; rank <= exactKeys; rank += 1) {
    weights.push({ weight: rank ** -exponent, count: 1 });
  }
  if (keyspaceSize > exactKeys) {
    const tailStart = exactKeys + 1;
    const ratio = (keyspaceSize / tailStart) ** (1 / BUCKET_COUNT);
    let first = tailStart;
    for (let bucket = 1; bucket <= BUCKET_COUNT && first <= keyspaceSize; bucket += 1) {
      const last =
        bucket === BUCKET_COUNT
          ? keyspaceSize
          : Math.min(keyspaceSize, Math.max(first, Math.floor(tailStart * ratio ** bucket) - 1));
      const count = last - first + 1;
      weights.push({ weight: integrateZipf(first, last, exponent), count });
      first = last + 1;
    }
  }

  const totalWeight = weights.reduce((sum, entry) => sum + entry.weight, 0);
  return weights.map((entry) => ({
    probability: entry.weight / entry.count / totalWeight,
    count: entry.count,
  }));
}
