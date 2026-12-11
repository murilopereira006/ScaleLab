import { describe, expect, it } from "vitest";
import type { RequestTrace, TraceSpan } from "./contracts";
import {
  TraceBuffer,
  TraceDraft,
  assertValidTraceSampling,
  shiftTrace,
  traceWeight,
} from "./traces";

const span = (spanId: number, parentSpanId: number | null, startMs: number): TraceSpan => ({
  spanId,
  parentSpanId,
  nodeId: `n${String(spanId)}`,
  startMs,
  endMs: startMs + 5,
  queueWaitMs: 0,
  outcome: "ok",
});

describe("TraceDraft", () => {
  it("builds a sampled trace with the spans in the order the calls were made", () => {
    const draft = new TraceDraft(7, "web", 100, 50);
    // Calls end from the inside out: the callee before its caller.
    draft.addSpan(span(2, 1, 110));
    draft.addSpan(span(1, null, 100));

    const trace = draft.finish(130, "ok");

    expect(trace).toMatchObject({
      traceId: 7,
      requestClassId: "web",
      startMs: 100,
      endMs: 130,
      outcome: "ok",
      sampled: true,
      weight: 50,
    });
    expect(trace.spans.map((entry) => entry.spanId)).toEqual([1, 2]);
    // The causality is kept: the second call names the first as its parent.
    expect(trace.spans[1]?.parentSpanId).toBe(1);
  });
});

describe("TraceBuffer", () => {
  const trace = (traceId: number): RequestTrace =>
    new TraceDraft(traceId, "web", 0, 1).finish(1, "ok");

  it("keeps the last traces and drops the oldest", () => {
    const buffer = new TraceBuffer(2);
    [1, 2, 3].forEach((id) => {
      buffer.add(trace(id));
    });

    expect(buffer.list().map((entry) => entry.traceId)).toEqual([2, 3]);
    expect(buffer.size).toBe(2);
    expect(() => new TraceBuffer(0)).toThrow(RangeError);
  });
});

describe("sampling", () => {
  it("weighs a trace by how many requests it stands for", () => {
    expect(traceWeight(0.01)).toBeCloseTo(100, 9);
    expect(traceWeight(1)).toBe(1);
    expect(traceWeight(0)).toBe(0);
  });

  it("refuses a probability outside 0 to 1 and a capacity that is not a whole number", () => {
    expect(() => {
      assertValidTraceSampling({ probability: 0.5, capacity: 10 });
    }).not.toThrow();
    expect(() => {
      assertValidTraceSampling({ probability: 1.5, capacity: 10 });
    }).toThrow(RangeError);
    expect(() => {
      assertValidTraceSampling({ probability: 0.5, capacity: 0 });
    }).toThrow(RangeError);
  });
});

describe("shifted traces", () => {
  it("move every instant and the id, and keep durations", () => {
    const trace = new TraceDraft(3, "read", 10, 2);
    trace.addSpan({
      spanId: 1,
      parentSpanId: null,
      nodeId: "api",
      startMs: 10,
      endMs: 30,
      queueWaitMs: 5,
      outcome: "ok",
    });
    const shifted = shiftTrace(trace.finish(30, "ok"), 1000, 500);
    expect(shifted.traceId).toBe(503);
    expect(shifted.startMs).toBe(1010);
    expect(shifted.endMs).toBe(1030);
    expect(shifted.spans[0]).toMatchObject({ startMs: 1010, endMs: 1030, queueWaitMs: 5 });
  });
});
