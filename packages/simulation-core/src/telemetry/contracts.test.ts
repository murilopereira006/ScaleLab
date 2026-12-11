import { describe, expect, it } from "vitest";
import {
  METRIC_ORIGINS,
  METRIC_UNITS,
  describeOrigin,
  isSimulated,
  type MetricSample,
  type RequestTrace,
  type SyntheticLogEntry,
} from "./contracts";

describe("telemetry contracts", () => {
  const sample = (origin: MetricSample["origin"]): MetricSample => ({
    name: "node.utilization",
    value: 0.5,
    unit: "ratio",
    origin,
    atMs: 1000,
    labels: { node: "api" },
  });

  it("tells a simulated figure from an estimate, in words", () => {
    expect(isSimulated(sample("simulated"))).toBe(true);
    expect(isSimulated(sample("estimated"))).toBe(false);
    expect(describeOrigin("simulated")).toBe("simulated");
    expect(describeOrigin("estimated")).toBe("analytical estimate");
    expect(METRIC_ORIGINS).toEqual(["simulated", "estimated"]);
  });

  it("gives every metric a unit from a closed list", () => {
    expect(METRIC_UNITS).toContain("requests/s");
    expect(METRIC_UNITS).toContain("ms");
    expect(new Set(METRIC_UNITS).size).toBe(METRIC_UNITS.length);
  });

  it("marks logs as synthetic and traces as sampled, in their types", () => {
    const log: SyntheticLogEntry = {
      id: 1,
      atMs: 5,
      level: "warn",
      nodeId: "api",
      code: "request.rejected",
      message: "A request was turned away.",
      synthetic: true,
    };
    const trace: RequestTrace = {
      traceId: 1,
      requestClassId: "web",
      startMs: 0,
      endMs: 10,
      outcome: "ok",
      spans: [],
      sampled: true,
      weight: 100,
    };

    expect(log.synthetic).toBe(true);
    expect(trace.sampled).toBe(true);
  });
});
