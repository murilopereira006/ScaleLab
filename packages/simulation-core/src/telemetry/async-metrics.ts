import type { MetricSample } from "./contracts";

/** What the messages from a queue to a worker have counted since the run began. */
export interface AsyncPathCounters {
  readonly queueNodeId: string;
  readonly workerNodeId: string;
  readonly published: number;
  readonly started: number;
  readonly completed: number;
  readonly failed: number;
  readonly expired: number;
  readonly rejected: number;
  /** Messages waiting right now, and how long the oldest has waited, in milliseconds. */
  readonly backlog: number;
  readonly oldestMessageAgeMs: number;
  /** Time from publication to the end of the job, summed over the completed jobs, in ms. */
  readonly sojournTotalMs: number;
}

export interface AsyncCountersSnapshot {
  readonly timeMs: number;
  readonly paths: readonly AsyncPathCounters[];
}

/** What a queue and its worker did over the interval between two snapshots. Simulated. */
export interface AsyncInterval {
  readonly queueNodeId: string;
  readonly workerNodeId: string;
  readonly startMs: number;
  readonly endMs: number;
  /** Messages the queue accepted, per second. */
  readonly publishedPerSecond: number;
  /** Jobs that ended, per second. */
  readonly completedPerSecond: number;
  /** Messages waiting at the end of the interval. */
  readonly backlog: number;
  /** How long the oldest waiting message has waited, in milliseconds. */
  readonly oldestMessageAgeMs: number;
  /** Mean time from publication to the end of the job, in milliseconds: end to end. */
  readonly meanEndToEndMs: number;
  /** Messages lost in the interval: expired, rejected or whose job failed. */
  readonly lost: number;
}

const MILLISECONDS_PER_SECOND = 1000;
const pathKey = (path: Pick<AsyncPathCounters, "queueNodeId" | "workerNodeId">) =>
  `${path.queueNodeId}->${path.workerNodeId}`;

/** Backlog, message age and end-to-end latency of the asynchronous paths, per interval. */
export class AsyncMetricsCollector {
  private previous: AsyncCountersSnapshot | null = null;
  private readonly history = new Map<string, AsyncInterval[]>();

  constructor(private readonly capacity = 600) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(`The capacity must be a positive integer, received ${capacity}`);
    }
  }

  record(snapshot: AsyncCountersSnapshot): readonly AsyncInterval[] {
    const before = this.previous;
    this.previous = snapshot;
    if (before === null || snapshot.timeMs <= before.timeMs) {
      return [];
    }
    const seconds = (snapshot.timeMs - before.timeMs) / MILLISECONDS_PER_SECOND;
    const intervals = snapshot.paths.map((path): AsyncInterval => {
      const old = before.paths.find((candidate) => pathKey(candidate) === pathKey(path));
      const completed = path.completed - (old?.completed ?? 0);
      return {
        queueNodeId: path.queueNodeId,
        workerNodeId: path.workerNodeId,
        startMs: before.timeMs,
        endMs: snapshot.timeMs,
        publishedPerSecond: (path.published - (old?.published ?? 0)) / seconds,
        completedPerSecond: completed / seconds,
        backlog: path.backlog,
        oldestMessageAgeMs: path.oldestMessageAgeMs,
        meanEndToEndMs:
          completed === 0 ? 0 : (path.sojournTotalMs - (old?.sojournTotalMs ?? 0)) / completed,
        lost:
          path.expired -
          (old?.expired ?? 0) +
          (path.rejected - (old?.rejected ?? 0)) +
          (path.failed - (old?.failed ?? 0)),
      };
    });
    for (const interval of intervals) {
      const key = pathKey(interval);
      const kept = [...(this.history.get(key) ?? []), interval];
      this.history.set(key, kept.length > this.capacity ? kept.slice(-this.capacity) : kept);
    }
    return intervals;
  }

  series(queueNodeId: string, workerNodeId: string): readonly AsyncInterval[] {
    return this.history.get(pathKey({ queueNodeId, workerNodeId })) ?? [];
  }

  latest(): readonly AsyncInterval[] {
    return [...this.history.values()].flatMap((intervals) => {
      const last = intervals.at(-1);
      return last === undefined ? [] : [last];
    });
  }
}

export function asyncIntervalToSamples(interval: AsyncInterval): MetricSample[] {
  const base = {
    origin: "simulated",
    atMs: interval.endMs,
    labels: { queue: interval.queueNodeId, worker: interval.workerNodeId },
  } as const;
  return [
    { ...base, name: "async.published", value: interval.publishedPerSecond, unit: "jobs/s" },
    { ...base, name: "async.completed", value: interval.completedPerSecond, unit: "jobs/s" },
    { ...base, name: "async.backlog", value: interval.backlog, unit: "messages" },
    { ...base, name: "async.oldest_message_age", value: interval.oldestMessageAgeMs, unit: "ms" },
    { ...base, name: "async.end_to_end_latency", value: interval.meanEndToEndMs, unit: "ms" },
  ];
}
