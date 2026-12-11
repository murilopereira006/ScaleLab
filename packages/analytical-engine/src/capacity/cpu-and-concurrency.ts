const MILLISECONDS_PER_SECOND = 1000;

/** CPU in use, in cores: requests per second times the CPU time each one needs. */
export function calculateCpuDemand(arrivalRatePerSecond: number, cpuTimeMs: number): number {
  return (arrivalRatePerSecond * cpuTimeMs) / MILLISECONDS_PER_SECOND;
}

/**
 * Slots in use according to Little's law: L = lambda * W, where W is how long a request keeps
 * its slot, waiting for dependencies included.
 */
export function calculateConcurrencyDemand(
  arrivalRatePerSecond: number,
  holdTimeMs: number,
): number {
  return (arrivalRatePerSecond * holdTimeMs) / MILLISECONDS_PER_SECOND;
}
