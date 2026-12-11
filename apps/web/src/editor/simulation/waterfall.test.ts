import type { RequestTrace, TraceSpan } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { buildWaterfall } from "./waterfall";

const span = (
  spanId: number,
  parentSpanId: number | null,
  nodeId: string,
  startMs: number,
  endMs: number,
  queueWaitMs = 0,
  outcome: TraceSpan["outcome"] = "ok",
): TraceSpan => ({ spanId, parentSpanId, nodeId, startMs, endMs, queueWaitMs, outcome });

const trace: RequestTrace = {
  traceId: 7,
  requestClassId: "web",
  startMs: 100,
  endMs: 160,
  outcome: "ok",
  sampled: true,
  weight: 10,
  spans: [
    span(3, 2, "db", 130, 155, 5),
    span(1, null, "lb", 100, 160),
    span(2, 1, "api", 110, 158, 2),
    span(4, 1, "cache", 105, 108),
  ],
};

describe("trace waterfall", () => {
  const waterfall = buildWaterfall(trace);

  it("lays the calls out as a tree, depth first, siblings by start", () => {
    expect(waterfall.rows.map((row) => [row.nodeId, row.depth])).toEqual([
      ["lb", 0],
      ["cache", 1],
      ["api", 1],
      ["db", 2],
    ]);
  });

  it("measures every call from the start of the request", () => {
    expect(waterfall.totalMs).toBe(60);
    expect(waterfall.rows.map((row) => row.offsetMs)).toEqual([0, 5, 10, 30]);
    expect(waterfall.rows.map((row) => row.durationMs)).toEqual([60, 3, 48, 25]);
  });

  it("separates the time of a call from the time of the calls it made", () => {
    // lb: 60 ms, of which api (48) and cache (3) are other calls.
    expect(waterfall.rows[0]?.selfMs).toBe(9);
    expect(waterfall.rows[2]?.selfMs).toBe(23);
    expect(waterfall.rows[3]?.queueWaitMs).toBe(5);
  });

  it("puts a call whose parent was lost at the top, and keeps the weight of the sample", () => {
    const orphan = buildWaterfall({ ...trace, spans: [span(9, 99, "db", 120, 130)] });
    expect(orphan.rows[0]?.depth).toBe(0);
    expect(waterfall.weight).toBe(10);
  });
});
