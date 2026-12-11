import { ExecutionError, type RandomStream } from "@scalelab/simulation-core";

/**
 * How the time a step takes varies around the mean the request class declares.
 *
 * - `constant`: always the mean (a deterministic server, M/D/c).
 * - `exponential`: mean equal to standard deviation (M/M/c; the model the analytical engine uses).
 * - `lognormal`: a long right tail with the given coefficient of variation (standard deviation
 *   divided by the mean), like real request latencies.
 */
export type ServiceTimeDistribution =
  | { readonly kind: "constant" }
  | { readonly kind: "exponential" }
  | { readonly kind: "lognormal"; readonly coefficientOfVariation: number };

export const DEFAULT_SERVICE_TIME_DISTRIBUTION: ServiceTimeDistribution = { kind: "exponential" };

/** Checks a distribution coming from the outside (options, a scenario). */
export function assertValidServiceTimeDistribution(distribution: ServiceTimeDistribution): void {
  if (
    distribution.kind === "lognormal" &&
    !(
      distribution.coefficientOfVariation > 0 &&
      Number.isFinite(distribution.coefficientOfVariation)
    )
  ) {
    throw new ExecutionError(
      "INVALID_SERVICE_TIME_DISTRIBUTION",
      `The coefficient of variation must be a positive, finite number (got ${String(distribution.coefficientOfVariation)}).`,
    );
  }
}

/**
 * Draws one service time, in milliseconds, with the given mean. A mean of zero is always zero
 * and does not draw a number, so a free step does not move the stream.
 */
export function sampleServiceTime(
  distribution: ServiceTimeDistribution,
  meanMs: number,
  stream: RandomStream,
): number {
  if (meanMs <= 0) {
    return 0;
  }
  switch (distribution.kind) {
    case "constant":
      return meanMs;
    case "exponential":
      return stream.nextExponential(1 / meanMs);
    case "lognormal": {
      // For a lognormal, cv² = e^(σ²) − 1 and mean = e^(μ + σ²/2).
      const sigmaSquared = Math.log(1 + distribution.coefficientOfVariation ** 2);
      const mu = Math.log(meanMs) - sigmaSquared / 2;
      return Math.exp(mu + Math.sqrt(sigmaSquared) * stream.nextNormal());
    }
  }
}
