import type { MetricSample } from "./contracts";

/** What a connection has carried since the run began. */
export interface EdgeCounters {
  /** The node that called, or `client` for the first call of a request. */
  readonly from: string;
  readonly to: string;
  /** Calls that ended, in success or in error. */
  readonly calls: number;
  readonly errors: number;
  /** Time those calls took in total, in milliseconds. */
  readonly latencySumMs: number;
}

export interface EdgeCountersSnapshot {
  readonly timeMs: number;
  readonly edges: readonly EdgeCounters[];
}

/** What a connection carried over the interval between two snapshots. All of it is simulated. */
export interface EdgeInterval {
  readonly from: string;
  readonly to: string;
  readonly startMs: number;
  readonly endMs: number;
  /** Calls that ended in the interval, per second: the traffic. */
  readonly callsPerSecond: number;
  /** Share of those calls that ended in error, 0 to 1. */
  readonly errorRatio: number;
  /** Mean time of those calls, in milliseconds. */
  readonly meanLatencyMs: number;
}

const MILLISECONDS_PER_SECOND = 1000;

export function edgeKey(edge: Pick<EdgeCounters, "from" | "to">): string {
  return `${edge.from}->${edge.to}`;
}

/** Traffic, latency and errors of the connections, per interval, kept for the last `capacity`. */
export class EdgeMetricsCollector {
  private previous: EdgeCountersSnapshot | null = null;
  private readonly history = new Map<string, EdgeInterval[]>();

  constructor(private readonly capacity = 600) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(`The capacity must be a positive integer, received ${capacity}`);
    }
  }

  record(snapshot: EdgeCountersSnapshot): readonly EdgeInterval[] {
    const before = this.previous;
    this.previous = snapshot;
    if (before === null || snapshot.timeMs <= before.timeMs) {
      return [];
    }
    const seconds = (snapshot.timeMs - before.timeMs) / MILLISECONDS_PER_SECOND;
    const intervals = snapshot.edges.map((edge): EdgeInterval => {
      const old = before.edges.find((candidate) => edgeKey(candidate) === edgeKey(edge));
      const calls = edge.calls - (old?.calls ?? 0);
      return {
        from: edge.from,
        to: edge.to,
        startMs: before.timeMs,
        endMs: snapshot.timeMs,
        callsPerSecond: calls / seconds,
        errorRatio: calls === 0 ? 0 : (edge.errors - (old?.errors ?? 0)) / calls,
        meanLatencyMs: calls === 0 ? 0 : (edge.latencySumMs - (old?.latencySumMs ?? 0)) / calls,
      };
    });
    for (const interval of intervals) {
      const key = edgeKey(interval);
      const kept = [...(this.history.get(key) ?? []), interval];
      this.history.set(key, kept.length > this.capacity ? kept.slice(-this.capacity) : kept);
    }
    return intervals;
  }

  series(from: string, to: string): readonly EdgeInterval[] {
    return this.history.get(edgeKey({ from, to })) ?? [];
  }

  latest(): readonly EdgeInterval[] {
    return [...this.history.values()].flatMap((intervals) => {
      const last = intervals.at(-1);
      return last === undefined ? [] : [last];
    });
  }
}

export function edgeIntervalToSamples(interval: EdgeInterval): MetricSample[] {
  const base = {
    origin: "simulated",
    atMs: interval.endMs,
    labels: { from: interval.from, to: interval.to },
  } as const;
  return [
    { ...base, name: "edge.traffic", value: interval.callsPerSecond, unit: "requests/s" },
    { ...base, name: "edge.latency", value: interval.meanLatencyMs, unit: "ms" },
    { ...base, name: "edge.error_ratio", value: interval.errorRatio, unit: "ratio" },
  ];
}
