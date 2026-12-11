/**
 * Where a figure comes from. A **simulated** figure was produced by running requests through the
 * model (discrete-event engine). An **estimated** one comes from the analytical formulas. Neither
 * is a measurement of a real system, and the interface never shows one as the other.
 */
export const METRIC_ORIGINS = ["simulated", "estimated"] as const;
export type MetricOrigin = (typeof METRIC_ORIGINS)[number];

/** Units a metric is given in. Every metric has one: a number without a unit is not reported. */
export const METRIC_UNITS = [
  "requests/s",
  "jobs/s",
  "ms",
  "ratio",
  "count",
  "cores",
  "slots",
  "messages",
] as const;
export type MetricUnit = (typeof METRIC_UNITS)[number];

/** A figure of a run at a moment of virtual time. */
export interface MetricSample {
  /** For example `node.utilization` or `edge.latency`. */
  readonly name: string;
  readonly value: number;
  readonly unit: MetricUnit;
  readonly origin: MetricOrigin;
  /** Virtual time the figure is about, in milliseconds. */
  readonly atMs: number;
  /** What it is about: `node`, `edge`, `class`, `resource`... */
  readonly labels: Readonly<Record<string, string>>;
}

export const LOG_LEVELS = ["info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/**
 * A line of log made up by the simulator to describe something that happened in the model. It
 * is not output of a real system, and says so: `synthetic` is always true.
 */
export interface SyntheticLogEntry {
  readonly id: number;
  readonly atMs: number;
  readonly level: LogLevel;
  readonly nodeId: string | null;
  /** Machine-readable kind, for example `request.rejected` or `node.failed`. */
  readonly code: string;
  readonly message: string;
  readonly synthetic: true;
}

export const SPAN_OUTCOMES = ["ok", "rejected", "timeout", "failed", "abandoned"] as const;
export type SpanOutcome = (typeof SPAN_OUTCOMES)[number];

/** One call of a request, at one node. */
export interface TraceSpan {
  readonly spanId: number;
  /** The call that made this one, or null for the first. */
  readonly parentSpanId: number | null;
  readonly nodeId: string;
  readonly startMs: number;
  readonly endMs: number;
  /** Time spent waiting for a slot or a connection before the work started. */
  readonly queueWaitMs: number;
  readonly outcome: SpanOutcome;
}

/**
 * The path of one request through the system, with the cause of each step. Only a sample of the
 * requests is traced, and `weight` is how many requests the sample stands for.
 */
export interface RequestTrace {
  readonly traceId: number;
  readonly requestClassId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly outcome: SpanOutcome;
  readonly spans: readonly TraceSpan[];
  /** Always true: a trace is a sample of the requests, not all of them. */
  readonly sampled: true;
  readonly weight: number;
}

/** The label to show next to a figure, by its origin. */
export function describeOrigin(origin: MetricOrigin): string {
  return origin === "simulated" ? "simulated" : "analytical estimate";
}

/** Whether a sample can be shown as a result of the simulation. */
export function isSimulated(sample: Pick<MetricSample, "origin">): boolean {
  return sample.origin === "simulated";
}
