import { createDiscreteEventSession, type DiscreteEventSnapshot } from "@scalelab/des-engine";
import {
  DEFAULT_LATENCY_BOUNDS_MS,
  EdgeMetricsCollector,
  NodeMetricsCollector,
  calculateLatencyPercentile,
  type SimulationInput,
} from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";

/**
 * The telemetry the interface draws is built from the counters of the engine, step by step. These
 * tests run the discrete-event engine as a stream, the way the application does, and check that
 * what the collectors add up to is what the engine finished with: the aggregation loses and
 * invents nothing, and the pace of the playback has no say in the numbers.
 */
const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const connection = {
  protocol: "http",
  latencyMs: 2,
  timeoutMs: null,
  maxRetries: 1,
  retryBackoff: "fixed",
  retryBackoffBaseMs: 20,
  retryJitterRatio: 0,
  propagateDeadline: false,
} as const;

/** A server that is a little too small for its load, so that it queues, rejects and times out. */
function overloaded(seed = 5): SimulationInput {
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 2,
        maxConcurrencyPerReplica: 6,
        maxQueueLengthPerReplica: 8,
      },
    ],
    edges: [{ id: "e1", sourceNodeId: "client", targetNodeId: "api", connection }],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 90,
        steps: [{ nodeId: "api" as never, cpuTimeMs: 25, diskIops: 0, connectionHoldTimeMs: 0 }],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 110 },
      durationMs: 20_000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed,
  };
}

const OPTIONS = {
  traces: { probability: 1, capacity: 100_000 },
  logs: { capacity: 100_000 },
} as const;

/** Runs the engine in slices of the given length, the way a playback does, and returns the end state. */
function play(sliceMs: number, input = overloaded()) {
  const session = createDiscreteEventSession(input, OPTIONS);
  const nodes = new NodeMetricsCollector(10_000);
  const edges = new EdgeMetricsCollector(10_000);
  const intervals: {
    node: readonly ReturnType<NodeMetricsCollector["record"]>[number][];
    edge: readonly ReturnType<EdgeMetricsCollector["record"]>[number][];
  }[] = [];
  const feed = (snapshot: DiscreteEventSnapshot) => {
    intervals.push({
      node: nodes.record({ timeMs: snapshot.timeMs, nodes: snapshot.nodes }),
      edge: edges.record({ timeMs: snapshot.timeMs, edges: snapshot.edges }),
    });
  };
  feed(session.snapshot());
  for (let time = sliceMs; time < 40_000; time += sliceMs) {
    session.advanceTo(time);
    feed(session.snapshot());
  }
  session.advanceTo(Number.POSITIVE_INFINITY);
  const last = session.snapshot();
  feed(last);
  return { last, intervals, nodes, edges };
}

describe("aggregated counters against the engine", () => {
  const { last, intervals } = play(500);
  const api = last.nodes.find((node) => node.nodeId === "api");

  it("add up, interval by interval, to what the engine counted at the end", () => {
    let arrivals = 0;
    let completed = 0;
    let rejections = 0;
    for (const entry of intervals) {
      for (const interval of entry.node.filter((candidate) => candidate.nodeId === "api")) {
        const seconds = (interval.endMs - interval.startMs) / 1000;
        arrivals += interval.arrivalsPerSecond * seconds;
        completed += interval.throughputPerSecond * seconds;
        rejections += interval.rejectionRatio * interval.arrivalsPerSecond * seconds;
      }
    }
    expect(arrivals).toBeCloseTo(api?.arrivals ?? -1, 6);
    expect(completed).toBeCloseTo(api?.completedCalls ?? -1, 6);
    expect(rejections).toBeCloseTo(api?.rejections ?? -1, 6);
    // The scenario really did exercise the hard parts.
    expect(api?.rejections).toBeGreaterThan(0);
    expect(last.classes[0]?.timedOut).toBeGreaterThan(0);
  });

  it("count the calls of each connection once, with the errors that ended some of them", () => {
    let calls = 0;
    let errors = 0;
    for (const entry of intervals) {
      for (const interval of entry.edge.filter((candidate) => candidate.to === "api")) {
        const seconds = (interval.endMs - interval.startMs) / 1000;
        calls += interval.callsPerSecond * seconds;
        errors += interval.errorRatio * interval.callsPerSecond * seconds;
      }
    }
    const edge = last.edges.find((candidate) => candidate.to === "api");
    expect(calls).toBeCloseTo(edge?.calls ?? -1, 6);
    expect(errors).toBeCloseTo(edge?.errors ?? -1, 6);
  });

  it("keep every request: each one ends exactly once, and the latency histogram has the answered", () => {
    const entry = last.classes[0];
    expect(entry?.arrived).toBe(
      (entry?.completed ?? 0) +
        (entry?.rejected ?? 0) +
        (entry?.timedOut ?? 0) +
        (entry?.failed ?? 0),
    );
    expect(entry?.latencyBuckets.count).toBe(entry?.completed);
    expect(entry?.latencyBuckets.sumMs).toBeCloseTo(entry?.latencySumMs ?? -1, 6);
    expect(entry?.latencyBuckets.counts.reduce((sum, count) => sum + count, 0)).toBe(
      entry?.completed,
    );
  });

  it("give percentiles in the order they should be, within the bucket of the exact figure", () => {
    const histogram = last.classes[0]?.latencyBuckets;
    expect(histogram).toBeDefined();
    if (histogram === undefined) {
      return;
    }
    const p50 = calculateLatencyPercentile(histogram, 0.5);
    const p95 = calculateLatencyPercentile(histogram, 0.95);
    const p99 = calculateLatencyPercentile(histogram, 0.99);
    expect(p50).toBeLessThanOrEqual(p95);
    expect(p95).toBeLessThanOrEqual(p99);
    expect(p99).toBeLessThanOrEqual(histogram.maxMs);
    expect(p50).toBeGreaterThanOrEqual(histogram.minMs);

    // The engine keeps its own finer percentiles: the buckets can only be off by a bucket's width.
    const widthAt = (valueMs: number) => {
      const index = DEFAULT_LATENCY_BOUNDS_MS.findIndex((bound) => valueMs <= bound);
      const upper = DEFAULT_LATENCY_BOUNDS_MS[index] ?? histogram.maxMs;
      const lower = index > 0 ? (DEFAULT_LATENCY_BOUNDS_MS[index - 1] ?? 0) : 0;
      return upper - lower;
    };
    const exact95 = estimateExact(last, 0.95);
    const exact50 = estimateExact(last, 0.5);
    expect(Math.abs(p95 - exact95)).toBeLessThanOrEqual(widthAt(exact95));
    expect(Math.abs(p50 - exact50)).toBeLessThanOrEqual(widthAt(exact50));
    expect(p50).toBeGreaterThan(0);
  });

  it("have a trace for every request when all are sampled, and the outcomes add up", () => {
    const entry = last.classes[0];
    const outcomes = new Map<string, number>();
    for (const trace of last.traces) {
      outcomes.set(trace.outcome, (outcomes.get(trace.outcome) ?? 0) + 1);
    }
    expect(last.traces).toHaveLength(entry?.arrived ?? -1);
    expect(outcomes.get("ok") ?? 0).toBe(entry?.completed);
    expect(outcomes.get("timeout") ?? 0).toBe(entry?.timedOut);
    expect(outcomes.get("rejected") ?? 0).toBe(entry?.rejected);
  });

  it("have a log line for every rejection the node counted, all marked as synthetic", () => {
    const rejected = last.logs.filter((line) => line.code === "call.rejected");
    expect(rejected).toHaveLength(api?.rejections ?? -1);
    expect(new Set(last.logs.map((line) => line.synthetic))).toEqual(new Set([true]));
    expect(last.logsSuppressed).toBe(0);
  });
});

describe("the pace of the playback", () => {
  it("does not change a number: any slice length ends with the same counters", () => {
    const fine = play(50).last;
    const coarse = play(2000).last;
    const once = play(1_000_000).last;
    for (const other of [coarse, once]) {
      expect(other.classes).toEqual(fine.classes);
      expect(other.nodes).toEqual(fine.nodes);
      expect(other.edges).toEqual(fine.edges);
      expect(other.traces).toEqual(fine.traces);
      expect(other.eventsProcessed).toBe(fine.eventsProcessed);
    }
  });

  it("does not change them either when telemetry is on or off", () => {
    const withTelemetry = play(500).last;
    const session = createDiscreteEventSession(overloaded());
    session.advanceTo(Number.POSITIVE_INFINITY);
    const without = session.snapshot();
    expect(without.classes).toEqual(withTelemetry.classes);
    expect(without.nodes).toEqual(withTelemetry.nodes);
    expect(without.traces).toEqual([]);
  });

  it("is the same for the same seed and different for another", () => {
    expect(play(500, overloaded(5)).last.classes).toEqual(play(500, overloaded(5)).last.classes);
    expect(play(500, overloaded(6)).last.classes).not.toEqual(
      play(500, overloaded(5)).last.classes,
    );
  });
});

/** The p-th percentile of the latencies of the traces that were answered: the exact figure. */
function estimateExact(snapshot: DiscreteEventSnapshot, quantile: number): number {
  const latencies = snapshot.traces
    .filter((trace) => trace.outcome === "ok")
    .map((trace) => trace.endMs - trace.startMs)
    .sort((a, b) => a - b);
  const index = Math.min(latencies.length - 1, Math.ceil(quantile * latencies.length) - 1);
  return latencies[Math.max(0, index)] ?? 0;
}
