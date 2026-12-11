import { summarizeSamples } from "./monte-carlo";

/** Natural log of the gamma function (Lanczos approximation). */
function logGamma(x: number): number {
  const coefficients = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  }
  const shifted = x - 1;
  let sum = 0.99999999999980993;
  coefficients.forEach((coefficient, index) => {
    sum += coefficient / (shifted + index + 1);
  });
  const t = shifted + coefficients.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** Continued fraction of the regularized incomplete beta function (Lentz's method). */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = Math.abs(d) < tiny ? 1 / tiny : 1 / d;
  let result = d;
  for (let m = 1; m <= 300; m += 1) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 + even * d;
    d = Math.abs(d) < tiny ? 1 / tiny : 1 / d;
    c = 1 + even / c;
    c = Math.abs(c) < tiny ? tiny : c;
    result *= d * c;
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 + odd * d;
    d = Math.abs(d) < tiny ? 1 / tiny : 1 / d;
    c = 1 + odd / c;
    c = Math.abs(c) < tiny ? tiny : c;
    const change = d * c;
    result *= change;
    if (Math.abs(change - 1) < 1e-14) {
      break;
    }
  }
  return result;
}

/** Regularized incomplete beta function I_x(a, b). */
function regularizedBeta(a: number, b: number, x: number): number {
  if (x <= 0) {
    return 0;
  }
  if (x >= 1) {
    return 1;
  }
  const front = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  return x < (a + 1) / (a + b + 2)
    ? (front * betaContinuedFraction(a, b, x)) / a
    : 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

/** Probability that a Student t variable with `degreesOfFreedom` is at most `t`. */
export function studentTCdf(t: number, degreesOfFreedom: number): number {
  const x = degreesOfFreedom / (degreesOfFreedom + t * t);
  const tail = 0.5 * regularizedBeta(degreesOfFreedom / 2, 0.5, x);
  return t > 0 ? 1 - tail : tail;
}

/** The value `t` for which the Student t distribution has probability `probability` at or below it. */
export function studentTQuantile(probability: number, degreesOfFreedom: number): number {
  if (!(probability > 0 && probability < 1) || !(degreesOfFreedom > 0)) {
    throw new RangeError(
      "The probability must be between 0 and 1 and the degrees of freedom positive.",
    );
  }
  if (probability === 0.5) {
    return 0;
  }
  let low = -1;
  let high = 1;
  while (studentTCdf(low, degreesOfFreedom) > probability) {
    low *= 2;
  }
  while (studentTCdf(high, degreesOfFreedom) < probability) {
    high *= 2;
  }
  for (let step = 0; step < 200; step += 1) {
    const middle = (low + high) / 2;
    if (studentTCdf(middle, degreesOfFreedom) < probability) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return (low + high) / 2;
}

export interface ConfidenceInterval {
  readonly level: number;
  readonly count: number;
  readonly mean: number;
  readonly standardError: number;
  /** Half the width of the interval: the mean is within this of the real value, with that confidence. */
  readonly halfWidth: number;
  readonly lower: number;
  readonly upper: number;
  /** Half width over the size of the mean: how precise the estimate is, as a share. */
  readonly relativeHalfWidth: number;
}

/**
 * Interval around the mean of independent runs that contains the mean of the real distribution
 * with the confidence given (default 95%), by the Student t distribution. It needs at least two
 * runs. It says how much the figure moves with the seed, which is the uncertainty of a stochastic
 * simulation; it says nothing about whether the model matches the real system.
 */
export function calculateConfidenceInterval(
  values: readonly number[],
  level = 0.95,
): ConfidenceInterval {
  if (values.length < 2) {
    throw new RangeError("A confidence interval needs at least two runs.");
  }
  if (!(level > 0 && level < 1)) {
    throw new RangeError(`The confidence level must be between 0 and 1 (got ${level}).`);
  }
  const summary = summarizeSamples(values);
  const standardError = summary.standardDeviation / Math.sqrt(summary.count);
  const halfWidth = studentTQuantile((1 + level) / 2, summary.count - 1) * standardError;
  return {
    level,
    count: summary.count,
    mean: summary.mean,
    standardError,
    halfWidth,
    lower: summary.mean - halfWidth,
    upper: summary.mean + halfWidth,
    relativeHalfWidth:
      summary.mean === 0 ? Number.POSITIVE_INFINITY : halfWidth / Math.abs(summary.mean),
  };
}

/**
 * Runs needed, roughly, for the interval to be `targetHalfWidth` wide on each side, given the
 * spread seen in a pilot of runs. The spread is itself an estimate, so treat this as a guide.
 */
export function estimateRunsNeeded(
  pilot: readonly number[],
  targetHalfWidth: number,
  level = 0.95,
): number {
  if (!(targetHalfWidth > 0)) {
    throw new RangeError("The target half width must be positive.");
  }
  const { standardDeviation, count } = summarizeSamples(pilot);
  const t = studentTQuantile((1 + level) / 2, Math.max(1, count - 1));
  return Math.max(2, Math.ceil(((t * standardDeviation) / targetHalfWidth) ** 2));
}
