import type {
  BottleneckReport,
  ClassMetrics,
  EngineResult,
  NodeMetrics,
  ResourceKind,
} from "@scalelab/simulation-core";
import type { AsyncPathAnalysis } from "../async";
import type { CacheAnalysis } from "../cache";
import type { DatabaseAnalysis } from "../database";
import type { HostContention } from "../host";

export interface AnalyticalNodeMetrics extends NodeMetrics {
  /** Probability that a request reaching the node is rejected because its queue is full. */
  readonly rejectionProbability: number;
  /** Mean time a request waits for a slot at the node before it starts, in milliseconds. */
  readonly slotWaitMs: number;
  /** Factor by which the shared host slows the node down. 1 when it has no host or no contention. */
  readonly hostSlowdown: number;
}

export interface AnalyticalClassMetrics extends ClassMetrics {
  /**
   * Mean time from the request reaching the first component to the answer, in milliseconds.
   * Infinity when a component on the path cannot keep up. Work behind a queue is not included:
   * the request ends when it publishes.
   */
  readonly meanLatencyMs: number;
  /** True when the mean latency is above what the client is willing to wait. */
  readonly exceedsClientTimeout: boolean;
  readonly clientTimeoutMs: number;
}

export interface AnalyticalAsyncPath extends AsyncPathAnalysis {
  readonly queueNodeId: string;
  /** The worker that consumes the queue, or null when none is connected. */
  readonly workerNodeId: string | null;
}

/** How much more traffic the architecture could take before its first resource saturates. */
export interface Headroom {
  /** Requests per second at which the most loaded resource reaches its capacity. Null without load. */
  readonly maxSustainableRatePerSecond: number | null;
  /** Factor between that rate and the operating rate. Above 1 there is room to grow. */
  readonly factor: number | null;
}

export interface AnalyticalResult extends EngineResult {
  readonly kind: "analytical";
  readonly nodes: readonly AnalyticalNodeMetrics[];
  readonly classes: readonly AnalyticalClassMetrics[];
  readonly bottleneck: BottleneckReport | null;
  readonly headroom: Headroom;
  readonly caches: readonly CacheAnalysis[];
  readonly databases: readonly DatabaseAnalysis[];
  readonly asyncPaths: readonly AnalyticalAsyncPath[];
  readonly hosts: readonly HostContention[];
  /** False when the cache hit ratios did not settle, so the figures are approximate. */
  readonly isConverged: boolean;
}

export type { ResourceKind };
