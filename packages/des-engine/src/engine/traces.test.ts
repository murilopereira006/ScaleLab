import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { createDiscreteEventSession } from "./discrete-event-engine";

function run(
  traces: { probability: number; capacity: number } | undefined,
  options: Parameters<typeof chainInput>[0] = {},
) {
  const session = createDiscreteEventSession(
    chainInput({
      steps: 3,
      cpuTimeMs: 10,
      ratePerSecond: 20,
      durationMs: 5000,
      seed: 7,
      ...options,
    }),
    { serviceTime: { kind: "constant" }, ...(traces === undefined ? {} : { traces }) },
  );
  session.advanceTo(Number.POSITIVE_INFINITY);
  return session.snapshot();
}

describe("sampled request traces", () => {
  it("are not collected unless asked for", () => {
    expect(run(undefined).traces).toEqual([]);
  });

  it("keep a causal tree of spans, each inside its parent", () => {
    const [trace] = run({ probability: 1, capacity: 10 }).traces;
    expect(trace).toBeDefined();
    const spans = trace?.spans ?? [];
    expect(spans.length).toBeGreaterThanOrEqual(3);
    const byId = new Map(spans.map((span) => [span.spanId, span]));
    for (const span of spans) {
      expect(span.endMs).toBeGreaterThanOrEqual(span.startMs);
      if (span.parentSpanId !== null) {
        const parent = byId.get(span.parentSpanId);
        expect(parent).toBeDefined();
        expect(span.startMs).toBeGreaterThanOrEqual(parent?.startMs ?? 0);
        expect(span.endMs).toBeLessThanOrEqual(parent?.endMs ?? 0);
      }
    }
    expect(trace?.outcome).toBe("ok");
    expect(trace?.sampled).toBe(true);
  });

  it("sample about the probability asked for and weigh each trace by its inverse", () => {
    const snapshot = run({ probability: 0.25, capacity: 1000 }, { durationMs: 20000 });
    const completed = snapshot.classes[0]?.completed ?? 0;
    const share = snapshot.traces.length / completed;
    expect(share).toBeGreaterThan(0.18);
    expect(share).toBeLessThan(0.32);
    expect(snapshot.traces.every((trace) => trace.weight === 4)).toBe(true);
  });

  it("keep only the last traces when the buffer is full", () => {
    const snapshot = run({ probability: 1, capacity: 5 });
    expect(snapshot.traces).toHaveLength(5);
  });

  it("are the same for the same seed and do not change the results", () => {
    const a = run({ probability: 0.5, capacity: 50 });
    const b = run({ probability: 0.5, capacity: 50 });
    expect(a.traces).toEqual(b.traces);
    const without = run(undefined);
    expect(a.classes).toEqual(without.classes);
  });

  it("record failures and the wait in the queue", () => {
    const snapshot = run(
      { probability: 1, capacity: 500 },
      { maxConcurrency: 1, maxQueue: 2, cpuTimeMs: 50, ratePerSecond: 40, durationMs: 3000 },
    );
    const outcomes = new Set(snapshot.traces.map((trace) => trace.outcome));
    expect(outcomes.size).toBeGreaterThan(1);
    const waited = snapshot.traces
      .flatMap((trace) => trace.spans)
      .some((span) => span.queueWaitMs > 0);
    expect(waited).toBe(true);
  });
});
