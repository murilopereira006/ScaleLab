import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { createDiscreteEventSession, runDiscreteEventSimulation } from "./discrete-event-engine";

const input = chainInput({ steps: 2, ratePerSecond: 80, durationMs: 6000, seed: 4 });

describe("discrete event session", () => {
  it("gives the same result in pieces as in one go", () => {
    const session = createDiscreteEventSession(input);
    for (let time = 500; time <= 8000; time += 500) {
      session.advanceTo(time);
    }
    session.advanceTo(Number.POSITIVE_INFINITY);

    expect(session.finish()).toEqual(runDiscreteEventSimulation(input));
    expect(session.isIdle).toBe(true);
  });

  it("stops at the time it was asked to and leaves the rest for later", () => {
    const session = createDiscreteEventSession(input);

    session.advanceTo(1000);

    expect(session.nowMs).toBeLessThanOrEqual(1000);
    expect(session.isIdle).toBe(false);
    expect(session.snapshot().classes[0]?.arrived).toBeGreaterThan(0);
  });

  it("has counters that only grow, and that add up", () => {
    const session = createDiscreteEventSession(input);
    let previous = session.snapshot();

    for (let time = 600; time <= 9000; time += 600) {
      session.advanceTo(time);
      const next = session.snapshot();
      expect(next.eventsProcessed).toBeGreaterThanOrEqual(previous.eventsProcessed);
      for (const [index, entry] of next.classes.entries()) {
        const before = previous.classes[index];
        expect(entry.arrived).toBeGreaterThanOrEqual(before?.arrived ?? 0);
        expect(entry.completed).toBeGreaterThanOrEqual(before?.completed ?? 0);
        expect(
          entry.completed + entry.rejected + entry.timedOut + entry.failed,
        ).toBeLessThanOrEqual(entry.arrived);
      }
      previous = next;
    }
    const last = previous.classes[0];
    expect((last?.completed ?? 0) + (last?.rejected ?? 0)).toBe(last?.arrived);
  });

  it("measures the time calls spend at each node", () => {
    const session = createDiscreteEventSession(
      chainInput({ cpuTimeMs: 10, ratePerSecond: 10, arrivalModel: "deterministic" }),
      {
        serviceTime: { kind: "constant" },
      },
    );
    session.advanceTo(Number.POSITIVE_INFINITY);
    const node = session.snapshot().nodes.find((entry) => entry.nodeId === "api-0");

    expect((node?.sojournTotalMs ?? 0) / (node?.completedCalls ?? 1)).toBeCloseTo(10, 6);
  });
});

describe("external arrival schedule", () => {
  it("replaces the arrivals of the workload with the ones it is given", () => {
    const result = runDiscreteEventSimulation(chainInput({ ratePerSecond: 500, cpuTimeMs: 5 }), {
      serviceTime: { kind: "constant" },
      arrivalSchedule: [{ classIndex: 0, timesMs: [10, 20, 30, 1000] }],
    });

    expect(result.classes[0]?.arrived).toBe(4);
    expect(result.classes[0]?.completed).toBe(4);
  });

  it("gives no arrivals to a class that is left out", () => {
    const result = runDiscreteEventSimulation(chainInput({ ratePerSecond: 500 }), {
      arrivalSchedule: [],
    });

    expect(result.classes[0]?.arrived).toBe(0);
  });
});
