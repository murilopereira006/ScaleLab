import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { createDiscreteEventSession, runDiscreteEventSimulation } from "./discrete-event-engine";

describe("latency buckets of a run", () => {
  it("hold every completed request once", () => {
    const result = runDiscreteEventSimulation(
      chainInput({ steps: 2, ratePerSecond: 100, durationMs: 5000 }),
    );
    const metrics = result.classes[0];

    expect(metrics?.latencyBuckets.count).toBe(metrics?.completed);
    expect(metrics?.latencyBuckets.counts.reduce((sum, count) => sum + count, 0)).toBe(
      metrics?.completed,
    );
    expect((metrics?.latencyBuckets.sumMs ?? 0) / (metrics?.latencyBuckets.count ?? 1)).toBeCloseTo(
      metrics?.meanLatencyMs ?? 0,
      6,
    );
  });

  it("put requests of 30 ms in the bucket up to 50 ms", () => {
    const result = runDiscreteEventSimulation(
      chainInput({
        steps: 3,
        cpuTimeMs: 10,
        ratePerSecond: 10,
        durationMs: 3000,
        arrivalModel: "deterministic",
      }),
      { serviceTime: { kind: "constant" } },
    );
    const buckets = result.classes[0]?.latencyBuckets;
    const boundsMs = buckets?.boundsMs ?? [];
    const counts = buckets?.counts ?? [];

    expect(counts[boundsMs.indexOf(50)]).toBe(result.classes[0]?.completed);
  });

  it("are in the snapshots, and grow", () => {
    const session = createDiscreteEventSession(
      chainInput({ ratePerSecond: 100, durationMs: 4000 }),
    );
    session.advanceTo(1000);
    const early = session.snapshot().classes[0]?.latencyBuckets.count ?? 0;
    session.advanceTo(Number.POSITIVE_INFINITY);

    expect(session.snapshot().classes[0]?.latencyBuckets.count).toBeGreaterThan(early);
  });
});
