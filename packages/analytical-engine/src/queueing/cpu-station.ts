import { analyzeMMc, type QueueMetrics } from "./queue-models";

const MILLISECONDS_PER_SECOND = 1000;

/**
 * The CPU of a node as a queue: M/M/c where c is the number of whole cores and each server runs
 * at the speed that makes the total capacity equal to the cores provisioned (so half a core is
 * one server at half speed).
 *
 * @param meanCpuTimeMs Mean CPU time of one request on a full core.
 */
export function analyzeCpuStation(
  arrivalRatePerSecond: number,
  meanCpuTimeMs: number,
  cores: number,
): QueueMetrics {
  const servers = Math.max(1, Math.floor(cores));
  const serviceRatePerServer = (cores / servers) * (MILLISECONDS_PER_SECOND / meanCpuTimeMs);
  return analyzeMMc(arrivalRatePerSecond, serviceRatePerServer, servers);
}
