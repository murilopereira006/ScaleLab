/** What the architecture costs for each request it answers, and how much of the spending is lost. */
export interface RequestEfficiency {
  /** Requests answered successfully in the period. */
  readonly successfulRequests: number;
  /** Cost of the period divided by the requests answered successfully, or null when none was. */
  readonly costPerSuccessfulRequest: number | null;
  /** The same for a million requests, for figures that are easier to read. */
  readonly costPerMillionSuccessfulRequests: number | null;
  /** Share of the requests that arrived and were answered, from 0 to 1; null when none arrived. */
  readonly successRatio: number | null;
  /**
   * The part of the cost that went to requests that were not answered, in proportion to their
   * share: an allocation, not something the bill shows. Null when no request arrived.
   */
  readonly costOfUnsuccessfulRequests: number | null;
}

export interface EfficiencyInput {
  /** What the architecture costs for the period, in any currency (the result is in the same). */
  readonly totalCost: number;
  /** Requests that arrived in the period. */
  readonly arrivedRequests: number;
  /** Requests answered successfully in the period. */
  readonly successfulRequests: number;
}

/**
 * The cost of a request that succeeded. Failed, rejected and timed-out requests cost as much as
 * the others (the machines were running for them too) but earn nothing, so they raise the cost
 * of each success: a design that turns away load looks cheaper per hour and dearer per success.
 */
export function calculateRequestEfficiency(input: EfficiencyInput): RequestEfficiency {
  if (input.successfulRequests > input.arrivedRequests || input.successfulRequests < 0) {
    throw new RangeError("Successful requests must be between zero and the requests that arrived.");
  }
  const perSuccess =
    input.successfulRequests === 0 ? null : input.totalCost / input.successfulRequests;
  const successRatio =
    input.arrivedRequests === 0 ? null : input.successfulRequests / input.arrivedRequests;
  return {
    successfulRequests: input.successfulRequests,
    costPerSuccessfulRequest: perSuccess,
    costPerMillionSuccessfulRequests: perSuccess === null ? null : perSuccess * 1e6,
    successRatio,
    costOfUnsuccessfulRequests: successRatio === null ? null : input.totalCost * (1 - successRatio),
  };
}

/**
 * The requests of a period from the rates of a run: the requests that arrive and the ones that
 * are answered in each second, held for the hours of the period.
 */
export function requestsOfPeriod(
  arrivedPerSecond: number,
  successfulPerSecond: number,
  hours: number,
): { readonly arrivedRequests: number; readonly successfulRequests: number } {
  const seconds = hours * 3600;
  return {
    arrivedRequests: arrivedPerSecond * seconds,
    successfulRequests: Math.min(successfulPerSecond, arrivedPerSecond) * seconds,
  };
}
