import { describe, expect, it } from "vitest";
import { asyncInput } from "../testing/scenarios";
import { createDiscreteEventSession } from "./discrete-event-engine";

describe("async counters of a run", () => {
  it("show the backlog and the age of the oldest message while the worker falls behind", () => {
    const session = createDiscreteEventSession(
      asyncInput({
        ratePerSecond: 100,
        workerConcurrency: 1,
        workerCores: 1,
        jobCpuTimeMs: 100,
        durationMs: 4000,
      }),
      { serviceTime: { kind: "constant" } },
    );

    session.advanceTo(2000);
    const path = session.snapshot().asyncPaths[0];

    expect(path?.backlog).toBeGreaterThan(100);
    // About 10 jobs per second against 100 arriving: the oldest message has waited most of the run.
    expect(path?.oldestMessageAgeMs).toBeGreaterThan(1500);
  });

  it("have no age when nothing waits, and add up when the run is over", () => {
    const session = createDiscreteEventSession(
      asyncInput({ ratePerSecond: 10, durationMs: 3000, jobCpuTimeMs: 20 }),
    );
    session.advanceTo(Number.POSITIVE_INFINITY);
    const path = session.snapshot().asyncPaths[0];

    expect(path?.backlog).toBe(0);
    expect(path?.oldestMessageAgeMs).toBe(0);
    expect(path?.published).toBe(
      (path?.completed ?? 0) + (path?.failed ?? 0) + (path?.expired ?? 0),
    );
    expect((path?.sojournTotalMs ?? 0) / (path?.completed ?? 1)).toBeGreaterThan(20);
  });
});
