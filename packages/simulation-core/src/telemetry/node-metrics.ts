import type { MetricSample } from "./contracts";

/** What a node has counted since the run began: only ever grows, except the two instants. */
export interface NodeCounters {
  readonly nodeId: string;
  readonly arrivals: number;
  readonly rejections: number;
  readonly completedCalls: number;
  /** Time the completed calls spent at the node, in total, in milliseconds. */
  readonly sojournTotalMs: number;
  /** Calls waiting for a slot or a connection right now. */
  readonly queued: number;
  readonly slotsInUse: number;
  /** Core-milliseconds and slot-milliseconds used since the start, and the capacity of each. */
  readonly cpuBusyMs: number;
  readonly cpuCores: number;
  readonly slotBusyMs: number;
  readonly slots: number;
}

/** The counters of every node at one moment of virtual time. */
export interface NodeCountersSnapshot {
  readonly timeMs: number;
  readonly nodes: readonly NodeCounters[];
}

/** What a node did over the interval between two snapshots. All of it is simulated. */
export interface NodeInterval {
  readonly nodeId: string;
  readonly startMs: number;
  readonly endMs: number;
  /** Calls that reached the node, per second. */
  readonly arrivalsPerSecond: number;
  /** Calls whose work at the node ended, per second: the throughput. */
  readonly throughputPerSecond: number;
  /** Share of the arrivals the node turned away, 0 to 1. */
  readonly rejectionRatio: number;
  /** Share of the cores in use on average, 0 to 1; null for nodes without a CPU. */
  readonly cpuUtilization: number | null;
  /** Share of the slots in use on average; null for nodes without slots. */
  readonly slotUtilization: number | null;
  /** Calls waiting at the end of the interval. */
  readonly queueLength: number;
  /** Mean time a call spent at the node in the interval, in milliseconds. */
  readonly meanSojournMs: number;
}

const MILLISECONDS_PER_SECOND = 1000;

/**
 * Turns the running counters of the nodes into figures per interval: the throughput, the use of
 * each resource, the queue. It keeps the last `capacity` intervals of each node for the charts.
 */
export class NodeMetricsCollector {
  private previous: NodeCountersSnapshot | null = null;
  private readonly history = new Map<string, NodeInterval[]>();

  constructor(private readonly capacity = 600) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(`The capacity must be a positive integer, received ${capacity}`);
    }
  }

  /** Takes the counters at a moment. The first call only sets the starting point. */
  record(snapshot: NodeCountersSnapshot): readonly NodeInterval[] {
    const before = this.previous;
    this.previous = snapshot;
    if (before === null || snapshot.timeMs <= before.timeMs) {
      return [];
    }
    const lengthMs = snapshot.timeMs - before.timeMs;
    const seconds = lengthMs / MILLISECONDS_PER_SECOND;
    const intervals = snapshot.nodes.map((node): NodeInterval => {
      const old = before.nodes.find((candidate) => candidate.nodeId === node.nodeId);
      const arrivals = node.arrivals - (old?.arrivals ?? 0);
      const completed = node.completedCalls - (old?.completedCalls ?? 0);
      return {
        nodeId: node.nodeId,
        startMs: before.timeMs,
        endMs: snapshot.timeMs,
        arrivalsPerSecond: arrivals / seconds,
        throughputPerSecond: completed / seconds,
        rejectionRatio: arrivals === 0 ? 0 : (node.rejections - (old?.rejections ?? 0)) / arrivals,
        cpuUtilization:
          node.cpuCores === 0
            ? null
            : (node.cpuBusyMs - (old?.cpuBusyMs ?? 0)) / (lengthMs * node.cpuCores),
        slotUtilization:
          node.slots === 0
            ? null
            : (node.slotBusyMs - (old?.slotBusyMs ?? 0)) / (lengthMs * node.slots),
        queueLength: node.queued,
        meanSojournMs:
          completed === 0 ? 0 : (node.sojournTotalMs - (old?.sojournTotalMs ?? 0)) / completed,
      };
    });
    for (const interval of intervals) {
      const kept = [...(this.history.get(interval.nodeId) ?? []), interval];
      this.history.set(
        interval.nodeId,
        kept.length > this.capacity ? kept.slice(-this.capacity) : kept,
      );
    }
    return intervals;
  }

  /** The last intervals of a node, oldest first. */
  series(nodeId: string): readonly NodeInterval[] {
    return this.history.get(nodeId) ?? [];
  }

  /** The most recent interval of every node. */
  latest(): readonly NodeInterval[] {
    return [...this.history.values()].flatMap((intervals) => {
      const last = intervals.at(-1);
      return last === undefined ? [] : [last];
    });
  }
}

/** The figures of an interval as typed metric samples: simulated, with units. */
export function nodeIntervalToSamples(interval: NodeInterval): MetricSample[] {
  const labels = { node: interval.nodeId };
  const base = { origin: "simulated", atMs: interval.endMs, labels } as const;
  const samples: MetricSample[] = [
    { ...base, name: "node.arrivals", value: interval.arrivalsPerSecond, unit: "requests/s" },
    { ...base, name: "node.throughput", value: interval.throughputPerSecond, unit: "requests/s" },
    { ...base, name: "node.rejection_ratio", value: interval.rejectionRatio, unit: "ratio" },
    { ...base, name: "node.queue_length", value: interval.queueLength, unit: "count" },
    { ...base, name: "node.sojourn", value: interval.meanSojournMs, unit: "ms" },
  ];
  if (interval.cpuUtilization !== null) {
    samples.push({
      ...base,
      name: "node.cpu_utilization",
      value: interval.cpuUtilization,
      unit: "ratio",
    });
  }
  if (interval.slotUtilization !== null) {
    samples.push({
      ...base,
      name: "node.slot_utilization",
      value: interval.slotUtilization,
      unit: "ratio",
    });
  }
  return samples;
}
