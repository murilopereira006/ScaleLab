import {
  calculateCacheHitRatio,
  calculateCacheWarmUpSeconds,
  type SimulationInput,
} from "@scalelab/simulation-core";
import { calculateCacheItemCapacity, calculateCacheWorkingSetBytes } from "../capacity";
import { propagateFlow, type FlowResult } from "../flow";
import type { GraphIndex } from "../graph";

const MAX_ITERATIONS = 100;
const CONVERGENCE_TOLERANCE = 1e-10;
const MILLISECONDS_PER_SECOND = 1000;

/** What the analysis found out about one cache. */
export interface CacheAnalysis {
  readonly nodeId: string;
  readonly lookupRatePerSecond: number;
  /** Fraction of lookups answered by the cache. A hit ends the request's path. */
  readonly hitRatio: number;
  readonly missRatio: number;
  /** Items that fit in the cache's memory. */
  readonly itemCapacity: number;
  readonly workingSetBytes: number;
  readonly occupancyItems: number;
  readonly residenceTimeSeconds: number;
  readonly holdsWholeKeyspace: boolean;
  /** Seconds a cold cache needs to reach 95% of its steady-state hit ratio. */
  readonly warmUpSeconds: number;
}

export interface CacheFlowResult {
  readonly flow: FlowResult;
  readonly caches: ReadonlyMap<string, CacheAnalysis>;
  /** Rounds the hit ratios needed to settle. */
  readonly iterations: number;
  readonly converged: boolean;
}

/**
 * Finds the flow of requests together with the hit ratio of every cache.
 *
 * The hit ratio of a cache depends on how many lookups reach it, and the lookups that reach a
 * cache depend on the hit ratio of the caches before it on the path. The two are solved by
 * repeating until the hit ratios stop changing. A single cache settles in two rounds.
 */
export function solveCacheFlow(input: SimulationInput, graph: GraphIndex): CacheFlowResult {
  const caches = input.nodes.flatMap((node) => (node.kind === "cache" ? [node] : []));
  let hitRatios = new Map<string, number>(caches.map((cache) => [cache.id, 0]));
  let flow = propagateFlow(input, graph, hitRatios);
  let analyses = new Map<string, CacheAnalysis>();
  let iterations = 0;
  let converged = caches.length === 0;

  while (!converged && iterations < MAX_ITERATIONS) {
    iterations += 1;
    const nextHitRatios = new Map<string, number>();
    analyses = new Map();
    for (const cache of caches) {
      const lookupRatePerSecond = flow.nodeArrivalRates.get(cache.id) ?? 0;
      const model = {
        keyspaceSize: cache.keyspaceSize,
        zipfExponent: cache.zipfExponent,
        itemCapacity: calculateCacheItemCapacity(cache),
        ttlSeconds: cache.ttlMs === null ? null : cache.ttlMs / MILLISECONDS_PER_SECOND,
        lookupRatePerSecond,
      };
      const result = calculateCacheHitRatio(model);
      nextHitRatios.set(cache.id, result.hitRatio);
      analyses.set(cache.id, {
        nodeId: cache.id,
        lookupRatePerSecond,
        hitRatio: result.hitRatio,
        missRatio: 1 - result.hitRatio,
        itemCapacity: model.itemCapacity,
        workingSetBytes: calculateCacheWorkingSetBytes(cache),
        occupancyItems: result.occupancyItems,
        residenceTimeSeconds: result.residenceTimeSeconds,
        holdsWholeKeyspace: result.holdsWholeKeyspace,
        warmUpSeconds: 0,
      });
    }
    const largestChange = caches.reduce(
      (largest, cache) =>
        Math.max(
          largest,
          Math.abs((nextHitRatios.get(cache.id) ?? 0) - (hitRatios.get(cache.id) ?? 0)),
        ),
      0,
    );
    hitRatios = nextHitRatios;
    flow = propagateFlow(input, graph, hitRatios);
    converged = largestChange < CONVERGENCE_TOLERANCE;
  }

  // The warm-up time is a property of the settled flow, so it is computed once, at the end.
  const settled = new Map<string, CacheAnalysis>();
  for (const [nodeId, analysis] of analyses) {
    const cache = caches.find((candidate) => candidate.id === nodeId);
    settled.set(nodeId, {
      ...analysis,
      warmUpSeconds:
        cache === undefined
          ? 0
          : calculateCacheWarmUpSeconds({
              keyspaceSize: cache.keyspaceSize,
              zipfExponent: cache.zipfExponent,
              itemCapacity: analysis.itemCapacity,
              ttlSeconds: cache.ttlMs === null ? null : cache.ttlMs / MILLISECONDS_PER_SECOND,
              lookupRatePerSecond: analysis.lookupRatePerSecond,
            }),
    });
  }
  return { flow, caches: settled, iterations, converged };
}
