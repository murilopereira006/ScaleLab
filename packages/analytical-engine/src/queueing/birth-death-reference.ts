/**
 * Independent reference for M/M/c/K queues, used only by tests. It solves the birth-death chain
 * directly with plain ratios (no logarithms, no closed formulas), so agreement with the engine's
 * implementation is evidence that both are right.
 */
export interface BirthDeathResult {
  readonly probabilities: readonly number[];
  readonly meanSystemLength: number;
  readonly meanQueueLength: number;
  /** Expected number of busy servers. */
  readonly meanBusyServers: number;
  readonly blocking: number;
}

export function solveBirthDeath(
  arrivalRate: number,
  serviceRate: number,
  servers: number,
  states: number,
): BirthDeathResult {
  // State n has arrival rate lambda and departure rate min(n, c) * mu. Detailed balance gives
  // p_n = p_{n-1} * lambda / (min(n, c) * mu).
  const weights = [1];
  for (let state = 1; state <= states; state += 1) {
    const previous = weights[state - 1] ?? 0;
    weights.push((previous * arrivalRate) / (Math.min(state, servers) * serviceRate));
  }
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const probabilities = weights.map((weight) => weight / total);
  let meanSystemLength = 0;
  let meanQueueLength = 0;
  let meanBusyServers = 0;
  probabilities.forEach((probability, state) => {
    meanSystemLength += state * probability;
    meanQueueLength += Math.max(0, state - servers) * probability;
    meanBusyServers += Math.min(state, servers) * probability;
  });
  return {
    probabilities,
    meanSystemLength,
    meanQueueLength,
    meanBusyServers,
    blocking: probabilities[states] ?? 0,
  };
}
