import { InterventionLog, type Intervention } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { webArchitecture } from "../testing/architectures";
import { HybridSession, type HybridTelemetry } from "./hybrid-simulation";

const entry = (id: string, atVirtualTimeMs: number, action: object): Intervention =>
  ({ id, atVirtualTimeMs, action }) as unknown as Intervention;

const des = {
  traces: { probability: 0.2, capacity: 500 },
  logs: { capacity: 500, maxPerCodePerSecond: 20 },
};

function drainAll(session: HybridSession): HybridTelemetry {
  const traces: HybridTelemetry["traces"][number][] = [];
  const logs: HybridTelemetry["logs"][number][] = [];
  const take = () => {
    const batch = session.drainTelemetry();
    traces.push(...batch.traces);
    logs.push(...batch.logs);
  };
  while (session.step() !== null) {
    take();
  }
  session.finish();
  take();
  return { traces, logs };
}

describe("telemetry of a hybrid run", () => {
  it("is empty when every node is fluid", () => {
    const session = new HybridSession(webArchitecture({ ratePerSecond: 50 }), { des });
    const all = drainAll(session);
    expect(all.traces).toEqual([]);
    expect(all.logs).toEqual([]);
  });

  it("collects each trace once, on the time of the run, for the nodes simulated one by one", () => {
    const session = new HybridSession(webArchitecture({ ratePerSecond: 800, durationMs: 10_000 }), {
      des,
      stepMs: 500,
    });
    const { traces } = drainAll(session);

    expect(traces.length).toBeGreaterThan(50);
    expect(new Set(traces.map((trace) => trace.traceId)).size).toBe(traces.length);
    expect(traces.every((trace) => trace.endMs >= trace.startMs && trace.endMs <= 40_000)).toBe(
      true,
    );
    expect(traces.every((trace) => trace.spans.length > 0 && trace.sampled)).toBe(true);
  });

  it("keeps its ids apart and its times in order across a replan", () => {
    const log = InterventionLog.from([
      entry("fail", 4000, { kind: "fail-node", nodeId: "db" }),
      entry("recover", 6000, { kind: "recover-node", nodeId: "db" }),
    ]);
    const session = new HybridSession(webArchitecture({ ratePerSecond: 800, durationMs: 10_000 }), {
      des,
      stepMs: 500,
      interventions: log,
    });
    const { traces, logs } = drainAll(session);

    expect(new Set(traces.map((trace) => trace.traceId)).size).toBe(traces.length);
    expect(new Set(logs.map((line) => line.id)).size).toBe(logs.length);
    expect(logs.some((line) => line.code === "node.failed" && line.atMs >= 3500)).toBe(true);
    expect(traces.some((trace) => trace.startMs > 6000)).toBe(true);
  });

  it("does not change the figures of the run", () => {
    const input = webArchitecture({ ratePerSecond: 800, durationMs: 10_000 });
    const plain = new HybridSession(input, { stepMs: 500 }).finish();
    const traced = new HybridSession(input, { des, stepMs: 500 }).finish();
    expect(traced.classes).toEqual(plain.classes);
    expect(traced.frames).toEqual(plain.frames);
  });
});

describe("work done by a hybrid run", () => {
  it("counts the events of the discrete region, across replans, and none when all is fluid", () => {
    expect(new HybridSession(webArchitecture({ ratePerSecond: 50 })).eventsProcessed).toBe(0);

    const session = new HybridSession(webArchitecture({ ratePerSecond: 800, durationMs: 6000 }), {
      stepMs: 500,
      interventions: InterventionLog.from([
        entry("down", 3000, { kind: "fail-node", nodeId: "db" }),
      ]),
    });
    let before = 0;
    while (session.step() !== null) {
      const now = session.eventsProcessed;
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
    }
    const total = session.eventsProcessed;
    const result = session.finish();
    expect(total).toBeGreaterThan(1000);
    expect(session.eventsProcessed).toBe(
      result.regionSegments.reduce((sum, segment) => sum + segment.eventsProcessed, 0),
    );
  });
});
