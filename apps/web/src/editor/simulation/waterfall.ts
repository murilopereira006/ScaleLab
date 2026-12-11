import type { RequestTrace, SpanOutcome } from "@scalelab/simulation-core";

/** One call of a traced request, placed on the timeline of the request. */
export interface WaterfallRow {
  readonly spanId: number;
  readonly nodeId: string;
  /** How deep in the chain of calls: 0 is the first call of the request. */
  readonly depth: number;
  /** Time from the start of the request, in virtual milliseconds. */
  readonly offsetMs: number;
  readonly durationMs: number;
  /** Time the call waited for a slot or a connection before it began. */
  readonly queueWaitMs: number;
  /** Time in this call and not in the calls it made: where the time went. */
  readonly selfMs: number;
  readonly outcome: SpanOutcome;
}

export interface Waterfall {
  readonly traceId: number;
  readonly requestClassId: string;
  readonly totalMs: number;
  readonly outcome: SpanOutcome;
  /** Requests this one stands for, since only a sample is traced. */
  readonly weight: number;
  readonly rows: readonly WaterfallRow[];
}

/** Lays the spans of a trace out as a tree, depth first, siblings by start time. */
export function buildWaterfall(trace: RequestTrace): Waterfall {
  const children = new Map<number | null, typeof trace.spans>();
  const known = new Set(trace.spans.map((span) => span.spanId));
  for (const span of trace.spans) {
    // A call whose parent is not in the trace (it was cut by the buffer) goes to the top.
    const parent =
      span.parentSpanId !== null && known.has(span.parentSpanId) ? span.parentSpanId : null;
    children.set(parent, [...(children.get(parent) ?? []), span]);
  }
  const rows: WaterfallRow[] = [];
  const visit = (parent: number | null, depth: number) => {
    const spans = [...(children.get(parent) ?? [])].sort(
      (a, b) => a.startMs - b.startMs || a.spanId - b.spanId,
    );
    for (const span of spans) {
      const inner = (children.get(span.spanId) ?? []).reduce(
        (sum, child) => sum + (child.endMs - child.startMs),
        0,
      );
      const durationMs = span.endMs - span.startMs;
      rows.push({
        spanId: span.spanId,
        nodeId: span.nodeId,
        depth,
        offsetMs: span.startMs - trace.startMs,
        durationMs,
        queueWaitMs: span.queueWaitMs,
        selfMs: Math.max(0, durationMs - inner),
        outcome: span.outcome,
      });
      visit(span.spanId, depth + 1);
    }
  };
  visit(null, 0);
  return {
    traceId: trace.traceId,
    requestClassId: trace.requestClassId,
    totalMs: trace.endMs - trace.startMs,
    outcome: trace.outcome,
    weight: trace.weight,
    rows,
  };
}

export const OUTCOME_SYMBOL: Readonly<Record<SpanOutcome, string>> = {
  ok: "✓",
  rejected: "⊘",
  timeout: "⏱",
  failed: "✖",
  abandoned: "…",
};
