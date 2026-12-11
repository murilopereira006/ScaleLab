import {
  buildZipfPopularity,
  calculateCacheHitRatio,
  calculateCacheItemCapacity,
  calculateHitRatioAtResidence,
  type CacheModelInput,
  type CacheModelResult,
  type PopularityClass,
  type SimulationNode,
} from "@scalelab/simulation-core";
import { LookupRateEstimator } from "./lookup-rate-estimator";

type CacheNode = Extract<SimulationNode, { kind: "cache" }>;

const MILLISECONDS_PER_SECOND = 1000;
/** How often the hit ratio is worked out again, in virtual milliseconds. */
const REFRESH_INTERVAL_MS = 100;
/** The steady state is solved again once the lookup rate moves by this share. */
const RATE_CHANGE_TO_RESOLVE = 0.05;

/**
 * The hit ratio of one cache during a run: Che's approximation for the steady state, reached
 * gradually after a cold start (the cache begins empty, so an item has only been cached for as
 * long as the run has lasted, until that exceeds the residence time of the steady state).
 */
export class CacheRuntime {
  private readonly popularity: readonly PopularityClass[];
  private readonly itemCapacity: number;
  private readonly estimator = new LookupRateEstimator();
  private steady: { readonly rate: number; readonly result: CacheModelResult } | null = null;
  private refreshedAtMs = Number.NEGATIVE_INFINITY;
  private hitRatio = 0;
  /** When the cache last started empty, in virtual milliseconds. */
  private coldSinceMs = 0;
  /** Whether the cache holds what it will hold, until it is restarted. */
  private warm: boolean;
  lookups = 0;
  hits = 0;

  constructor(
    private readonly node: CacheNode,
    /** Whether the cache starts with the items it will end up holding. */
    warm: boolean,
  ) {
    this.warm = warm;
    this.popularity = buildZipfPopularity(node.keyspaceSize, node.zipfExponent);
    this.itemCapacity = calculateCacheItemCapacity(node);
  }

  /** The cache lost its contents, as when its node crashed: it starts again from empty. */
  restart(nowMs: number): void {
    this.warm = false;
    this.coldSinceMs = nowMs;
    this.refreshedAtMs = Number.NEGATIVE_INFINITY;
  }

  recordLookup(nowMs: number): void {
    this.lookups += 1;
    this.estimator.record(nowMs);
  }

  /** Chance that a lookup finds its item at this moment. */
  hitProbability(nowMs: number): number {
    if (nowMs - this.refreshedAtMs >= REFRESH_INTERVAL_MS) {
      this.refreshedAtMs = nowMs;
      this.hitRatio = this.evaluate(nowMs);
    }
    return this.hitRatio;
  }

  private evaluate(nowMs: number): number {
    const rate = this.estimator.perSecond(nowMs);
    if (rate <= 0 || this.itemCapacity < 1) {
      return 0;
    }
    if (
      this.steady === null ||
      Math.abs(rate - this.steady.rate) > RATE_CHANGE_TO_RESOLVE * this.steady.rate
    ) {
      const input: CacheModelInput = {
        keyspaceSize: this.node.keyspaceSize,
        zipfExponent: this.node.zipfExponent,
        itemCapacity: this.itemCapacity,
        ttlSeconds: this.node.ttlMs === null ? null : this.node.ttlMs / MILLISECONDS_PER_SECOND,
        lookupRatePerSecond: rate,
      };
      this.steady = { rate, result: calculateCacheHitRatio(input, this.popularity) };
    }
    const steadyResidence = this.steady.result.residenceTimeSeconds;
    const residence = this.warm
      ? steadyResidence
      : Math.min((nowMs - this.coldSinceMs) / MILLISECONDS_PER_SECOND, steadyResidence);
    return calculateHitRatioAtResidence(this.popularity, rate, residence);
  }
}
