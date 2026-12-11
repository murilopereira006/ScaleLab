import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { createDiscreteEventSession } from "./discrete-event-engine";

function run(options: Parameters<typeof chainInput>[0]) {
  const session = createDiscreteEventSession(
    chainInput({ arrivalModel: "deterministic", ...options }),
    {
      serviceTime: { kind: "constant" },
    },
  );
  session.advanceTo(Number.POSITIVE_INFINITY);
  return session.snapshot();
}

describe("edge counters of a run", () => {
  it("count the calls on each connection of the path, with their latency", () => {
    const snapshot = run({ steps: 2, cpuTimeMs: 10, ratePerSecond: 10, durationMs: 5000 });
    const entry = snapshot.edges.find((edge) => edge.from === "client" && edge.to === "api-0");
    const inner = snapshot.edges.find((edge) => edge.from === "api-0" && edge.to === "api-1");

    expect(entry?.calls).toBe(snapshot.classes[0]?.completed);
    expect(inner?.calls).toBe(entry?.calls);
    // The first call includes the second: 20 ms against 10 ms.
    expect((entry?.latencySumMs ?? 0) / (entry?.calls ?? 1)).toBeCloseTo(20, 6);
    expect((inner?.latencySumMs ?? 0) / (inner?.calls ?? 1)).toBeCloseTo(10, 6);
    expect(entry?.errors).toBe(0);
  });

  it("count the calls that ended in error", () => {
    const snapshot = run({
      maxConcurrency: 1,
      maxQueue: 0,
      cpuTimeMs: 100,
      ratePerSecond: 50,
      durationMs: 3000,
    });
    const entry = snapshot.edges.find((edge) => edge.to === "api-0");

    expect(entry?.errors).toBeGreaterThan(0);
    expect((entry?.calls ?? 0) - (entry?.errors ?? 0)).toBe(snapshot.classes[0]?.completed);
  });

  it("only grow", () => {
    const session = createDiscreteEventSession(chainInput({ ratePerSecond: 50, durationMs: 4000 }));
    let before = 0;
    for (let time = 500; time <= 6000; time += 500) {
      session.advanceTo(time);
      const calls = session.snapshot().edges.reduce((sum, edge) => sum + edge.calls, 0);
      expect(calls).toBeGreaterThanOrEqual(before);
      before = calls;
    }
  });
});
