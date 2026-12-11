import {
  buildZipfPopularity,
  calculateCacheHitRatio,
  calculateCacheItemCapacity,
  calculateHitRatioAtResidence,
  calculateOccupancyAtResidence,
  type RandomStream,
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
  private steady: {
    readonly rate: number;
    readonly result: CacheModelResult;
    /** The same cache if items never expired: what capacity alone would give. */
    readonly byCapacity: CacheModelResult;
  } | null = null;
  /** Share of the misses that are items that expired, and whether the cache is full. */
  private expiredShare = 0;
  private full = false;
  private occupancy = 0;
  private refreshedAtMs = Number.NEGATIVE_INFINITY;
  private hitRatio = 0;
  /** When the cache last started empty, in virtual milliseconds. */
  private coldSinceMs = 0;
  /** Whether the cache holds what it will hold, until it is restarted. */
  private warm: boolean;
  lookups = 0;
  hits = 0;
  /** Misses of items that had expired (idle longer than the TTL). */
  expirations = 0;
  /** Insertions that pushed out the least recently used item of a full cache. */
  evictions = 0;
  /** Insertions into a cache with room: the first time an item is asked for. */
  fills = 0;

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

  /** Items the cache is expected to hold now, never more than its capacity. */
  occupancyItems(nowMs: number): number {
    this.hitProbability(nowMs);
    return this.occupancy;
  }

  get capacityItems(): number {
    return this.itemCapacity;
  }

  /**
   * A lookup missed and the item is put in the cache. Why it missed follows from Che's model:
   * the share of misses that would have been hits had items not expired is expiration; the rest
   * are first requests (while the cache has room) or evictions (once it is full).
   */
  recordMiss(nowMs: number, cause: RandomStream): void {
    this.hitProbability(nowMs);
    if (cause.nextFloat() < this.expiredShare) {
      this.expirations += 1;
    } else if (this.full) {
      this.evictions += 1;
    } else {
      this.fills += 1;
    }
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
      this.steady = {
        rate,
        result: calculateCacheHitRatio(input, this.popularity),
        byCapacity:
          input.ttlSeconds === null
            ? calculateCacheHitRatio(input, this.popularity)
            : calculateCacheHitRatio({ ...input, ttlSeconds: null }, this.popularity),
      };
    }
    const elapsedSeconds = this.warm
      ? Number.POSITIVE_INFINITY
      : (nowMs - this.coldSinceMs) / MILLISECONDS_PER_SECOND;
    const residence = Math.min(elapsedSeconds, this.steady.result.residenceTimeSeconds);
    const capacityResidence = Math.min(elapsedSeconds, this.steady.byCapacity.residenceTimeSeconds);
    const hit = calculateHitRatioAtResidence(this.popularity, rate, residence);
    const hitByCapacity = calculateHitRatioAtResidence(this.popularity, rate, capacityResidence);
    this.expiredShare = hit < 1 ? Math.max(0, (hitByCapacity - hit) / (1 - hit)) : 0;
    this.occupancy = Math.min(
      this.itemCapacity,
      calculateOccupancyAtResidence(this.popularity, rate, residence),
    );
    // Full: capacity, and not the TTL, is what limits how long items stay, and that time is over.
    this.full =
      !this.steady.byCapacity.holdsWholeKeyspace &&
      this.steady.byCapacity.residenceTimeSeconds <= this.steady.result.residenceTimeSeconds &&
      elapsedSeconds >= this.steady.byCapacity.residenceTimeSeconds;
    return hit;
  }
}
