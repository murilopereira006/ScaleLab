import { ExecutionError, ValidationError } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { VirtualClock } from "../clock/virtual-clock";
import { EventScheduler } from "../scheduler/event-scheduler";
import { chainInput } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

function codeOf(action: () => unknown): string | undefined {
  try {
    action();
  } catch (error) {
    return error instanceof ExecutionError ? error.code : undefined;
  }
  return undefined;
}

describe("execution limits", () => {
  it("stops a loop in which events keep happening at the same instant", () => {
    const clock = new VirtualClock();
    const scheduler = new EventScheduler({ clock, maxEventsAtSameInstant: 100 });
    scheduler.scheduleAt(5, { type: "request-arrival", sourceIndex: 0, epoch: 0 });

    const code = codeOf(() =>
      scheduler.run(() => {
        scheduler.scheduleAfter(0, { type: "request-arrival", sourceIndex: 0, epoch: 0 });
      }),
    );

    expect(code).toBe("ZERO_TIME_LOOP");
  });

  it("does not take events that happen at the same instant for a loop while time moves", () => {
    const clock = new VirtualClock();
    const scheduler = new EventScheduler({ clock, maxEventsAtSameInstant: 3 });
    for (let time = 0; time < 50; time += 1) {
      scheduler.scheduleAt(time, { type: "request-arrival", sourceIndex: 0, epoch: 0 });
      scheduler.scheduleAt(time, { type: "request-arrival", sourceIndex: 1, epoch: 0 });
    }

    expect(() => scheduler.run(() => undefined)).not.toThrow();
  });

  it("stops a run whose pending events grow without bound", () => {
    const clock = new VirtualClock();
    const scheduler = new EventScheduler({ clock, maxPendingEvents: 10 });

    const code = codeOf(() => {
      for (let index = 0; index < 20; index += 1) {
        scheduler.scheduleAt(index, { type: "request-arrival", sourceIndex: 0, epoch: 0 });
      }
    });

    expect(code).toBe("PENDING_EVENTS_EXCEEDED");
  });

  it("stops a run in which requests pile up faster than they finish", () => {
    // Requests take 1 s each on one slot and arrive 100 times a second.
    const input = chainInput({
      ratePerSecond: 100,
      cpuTimeMs: 1000,
      maxConcurrency: 1,
      maxQueue: 100_000,
      clientTimeoutMs: 3_600_000,
    });

    expect(codeOf(() => runDiscreteEventSimulation(input, { maxInFlightRequests: 200 }))).toBe(
      "TOO_MANY_REQUESTS_IN_FLIGHT",
    );
  });

  it("stops a run that would have too many arrivals", () => {
    const input = chainInput({ ratePerSecond: 1000, durationMs: 10_000 });

    expect(codeOf(() => runDiscreteEventSimulation(input, { maxArrivalsPerClass: 100 }))).toBe(
      "ARRIVAL_BUDGET_EXCEEDED",
    );
  });

  it("stops at the time limit and says the run was cut short", () => {
    const input = chainInput({ ratePerSecond: 50, durationMs: 10_000 });

    const cut = runDiscreteEventSimulation(input, { maxSimulatedTimeMs: 2000 });
    const whole = runDiscreteEventSimulation(input);

    expect(cut.truncated).toBe(true);
    expect(cut.simulatedDurationMs).toBeLessThanOrEqual(2000);
    expect(cut.eventsProcessed).toBeLessThan(whole.eventsProcessed);
    expect(whole.truncated).toBe(false);
  });

  it("refuses an edge that retries more than the limit allows", () => {
    const input = chainInput();
    const unbounded = {
      ...input,
      edges: input.edges.map((edge) => ({
        ...edge,
        connection: { ...edge.connection, maxRetries: 11 },
      })),
    };

    expect(() => runDiscreteEventSimulation(unbounded)).toThrow(ValidationError);
  });

  it("bounds the work a retry storm can create", () => {
    // Every attempt is turned away and retried 10 times at once, on every edge of the chain.
    const input = chainInput({
      steps: 3,
      ratePerSecond: 500,
      cpuTimeMs: 50,
      maxConcurrency: 1,
      maxQueue: 0,
      maxRetries: 10,
      durationMs: 5000,
    });

    const code = codeOf(() => runDiscreteEventSimulation(input, { maxEvents: 20_000 }));

    expect(code).toBe("EVENT_BUDGET_EXCEEDED");
  });
});
