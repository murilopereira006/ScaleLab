import type { RequestTrace, SpanOutcome, TraceSpan } from "./contracts";

/** How requests are chosen for tracing. */
export interface TraceSampling {
  /** Chance that a request is traced, from 0 (none) to 1 (all of them). */
  readonly probability: number;
  /** How many finished traces are kept; the oldest are dropped. */
  readonly capacity: number;
}

export function assertValidTraceSampling(sampling: TraceSampling): void {
  if (!(sampling.probability >= 0 && sampling.probability <= 1)) {
    throw new RangeError(
      `The trace probability must be between 0 and 1 (got ${sampling.probability}).`,
    );
  }
  if (!Number.isInteger(sampling.capacity) || sampling.capacity < 1) {
    throw new RangeError(
      `The trace capacity must be a positive integer (got ${sampling.capacity}).`,
    );
  }
}

/** The traces of the last requests that were sampled, oldest first. */
export class TraceBuffer {
  private readonly traces: RequestTrace[] = [];

  constructor(readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(`The capacity must be a positive integer, received ${capacity}`);
    }
  }

  add(trace: RequestTrace): void {
    this.traces.push(trace);
    if (this.traces.length > this.capacity) {
      this.traces.shift();
    }
  }

  get size(): number {
    return this.traces.length;
  }

  list(): readonly RequestTrace[] {
    return [...this.traces];
  }
}

/**
 * A trace being built while its request is still in the system. Spans are added as the calls of
 * the request end, in the order they end; `finish` closes it.
 */
export class TraceDraft {
  private readonly spans: TraceSpan[] = [];

  constructor(
    private readonly traceId: number,
    private readonly requestClassId: string,
    private readonly startMs: number,
    private readonly weight: number,
  ) {}

  addSpan(span: TraceSpan): void {
    this.spans.push(span);
  }

  finish(endMs: number, outcome: SpanOutcome): RequestTrace {
    // Spans in the order the calls were made, so the path reads from the first call to the last.
    const ordered = [...this.spans].sort((a, b) => a.startMs - b.startMs || a.spanId - b.spanId);
    return {
      traceId: this.traceId,
      requestClassId: this.requestClassId,
      startMs: this.startMs,
      endMs,
      outcome,
      spans: ordered,
      sampled: true,
      weight: this.weight,
    };
  }
}

/** Requests that one traced request stands for. */
export function traceWeight(probability: number): number {
  return probability > 0 ? 1 / probability : 0;
}

/**
 * The same trace on another timeline, `offsetMs` later, with an id moved by `idOffset`. A run
 * made of stretches that each count time from zero uses it to put every trace on the run's time.
 */
export function shiftTrace(trace: RequestTrace, offsetMs: number, idOffset = 0): RequestTrace {
  return {
    ...trace,
    traceId: trace.traceId + idOffset,
    startMs: trace.startMs + offsetMs,
    endMs: trace.endMs + offsetMs,
    spans: trace.spans.map((span) => ({
      ...span,
      startMs: span.startMs + offsetMs,
      endMs: span.endMs + offsetMs,
    })),
  };
}
