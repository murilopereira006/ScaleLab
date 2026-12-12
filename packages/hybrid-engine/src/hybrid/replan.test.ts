import { InterventionLog, type Intervention } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { webArchitecture } from "../testing/architectures";
import { HybridSession, runHybridSimulation } from "./hybrid-simulation";

const entry = (id: string, atVirtualTimeMs: number, action: object): Intervention =>
  ({ id, atVirtualTimeMs, action }) as unknown as Intervention;
const scale = (id: string, at: number, replicas: number) =>
  entry(id, at, { kind: "scale-node-replicas", nodeId: "other", replicas });

/** 3,000 requests per second of 2 ms on the last server: 6 cores of the 8 each replica has. */
const hot = webArchitecture({
  ratePerSecond: 3000,
  dbCores: 64,
  durationMs: 10_000,
  otherReplicas: 1,
});
const roomy = webArchitecture({
  ratePerSecond: 3000,
  dbCores: 64,
  durationMs: 10_000,
  otherReplicas: 4,
});

const modeOf = (modes: Readonly<Record<string, string>>, nodeId: string) => modes[nodeId];

describe("replanning at interventions", () => {
  it("keeps a node that stopped being busy simulated one by one, so that it keeps its state", () => {
    const log = InterventionLog.from([scale("up", 5000, 4)]);

    const result = runHybridSimulation(hot, { interventions: log, stepMs: 250 });
    const [replan] = result.replans;

    expect(replan?.atMs).toBe(5000);
    // The region is the same session: nothing restarted, nothing was lost on the way.
    expect(replan?.restartedRegion).toBe(false);
    expect(result.regionSegments).toHaveLength(1);
    expect(
      replan?.changes.map((change) => [change.nodeId, change.from, change.to]),
    ).not.toContainEqual(["other", "discrete", "fluid"]);
    expect(result.plan.modes.get("other")).toBe("discrete");
  });

  it("keeps the calls in progress when it scales the busy node", () => {
    const log = InterventionLog.from([scale("up", 5000, 4)]);
    const crowded = webArchitecture({
      ratePerSecond: 3800,
      dbCores: 64,
      durationMs: 10_000,
      otherReplicas: 1,
    });
    const session = new HybridSession(crowded, { stepMs: 250, interventions: log });
    for (let index = 0; index < 19; index += 1) {
      session.step();
    }
    const before = session.snapshot().region;
    expect(before?.nodes.find((node) => node.nodeId === "other")?.slotsInUse).toBeGreaterThan(0);
    const heldBefore = before?.nodes.find((node) => node.nodeId === "other")?.slotsInUse ?? 0;

    session.step();
    const after = session.snapshot().region;

    // The same session: its events and counters carry on, they do not start again from zero.
    expect(after?.eventsProcessed).toBeGreaterThan(before?.eventsProcessed ?? Infinity);
    expect(after?.nodes.find((node) => node.nodeId === "other")?.arrivals).toBeGreaterThan(
      before?.nodes.find((node) => node.nodeId === "other")?.arrivals ?? Infinity,
    );
    expect(heldBefore).toBeGreaterThan(0);
    const result = session.finish();
    const segment = result.regionSegments[0]?.classes[0];
    expect(result.regionSegments).toHaveLength(1);
    expect(segment?.arrived).toBe(
      (segment?.completed ?? 0) +
        (segment?.rejected ?? 0) +
        (segment?.timedOut ?? 0) +
        (segment?.failed ?? 0),
    );
  });

  it("moves a node that became busy to discrete mode", () => {
    const log = InterventionLog.from([scale("down", 4000, 1)]);

    const result = runHybridSimulation(roomy, { interventions: log, stepMs: 250 });

    expect(
      result.replans[0]?.changes.map((change) => [change.nodeId, change.from, change.to]),
    ).toContainEqual(["other", "fluid", "discrete"]);
    expect(result.region).not.toBeNull();
    expect(result.plan.modes.get("other")).toBe("discrete");
  });

  it("takes effect at the start of the first step at or after the time asked for", () => {
    const log = InterventionLog.from([scale("late", 5100, 4)]);

    const result = runHybridSimulation(hot, { interventions: log, stepMs: 250 });

    expect(result.replans[0]?.atMs).toBe(5250);
  });

  it("changes nothing for what already happened: the steps before are those of a run without it", () => {
    const log = InterventionLog.from([scale("up", 5000, 4)]);

    const changed = runHybridSimulation(hot, { interventions: log, stepMs: 250 });
    const plain = runHybridSimulation(hot, { stepMs: 250 });

    expect(changed.frames.slice(0, 20)).toEqual(plain.frames.slice(0, 20));
  });

  it("keeps every request of the region accounted for across the restart", () => {
    const log = InterventionLog.from([scale("down", 4000, 1)]);
    const result = runHybridSimulation(roomy, { interventions: log, stepMs: 250 });

    for (const segment of result.regionSegments) {
      const classMetrics = segment.classes[0];
      expect(
        (classMetrics?.completed ?? 0) +
          (classMetrics?.rejected ?? 0) +
          (classMetrics?.timedOut ?? 0) +
          (classMetrics?.failed ?? 0),
      ).toBe(classMetrics?.arrived);
    }
    // The region saw the requests of the stretch where the node was busy: 6 s of 3,000 per second.
    const arrived = result.regionSegments.reduce(
      (sum, segment) => sum + (segment.classes[0]?.arrived ?? 0),
      0,
    );
    expect(arrived).toBeGreaterThan(0.95 * 18_000);
    expect(arrived).toBeLessThan(1.05 * 18_000);
  });

  it("applies a failure to the region as it is, without restarting it", () => {
    const fail = entry("f", 3000, { kind: "fail-node", nodeId: "db" });
    const recover = entry("r", 5000, { kind: "recover-node", nodeId: "db" });
    const result = runHybridSimulation(webArchitecture({ ratePerSecond: 800, durationMs: 8000 }), {
      interventions: InterventionLog.from([fail, recover]),
      stepMs: 250,
    });
    const lost = result.frames.map((frame) => frame.classes[0]?.rejected ?? 0);

    expect(result.replans.every((replan) => !replan.restartedRegion)).toBe(true);
    expect(result.regionSegments).toHaveLength(1);
    // Nothing is lost before the failure, and a lot is lost while the database is down.
    expect(lost.slice(0, 11).reduce((sum, value) => sum + value, 0)).toBeLessThan(1);
    expect(lost.slice(12, 19).reduce((sum, value) => sum + value, 0)).toBeGreaterThan(1000);
  });

  it("loses what crosses a fluid node that is down", () => {
    const result = runHybridSimulation(webArchitecture({ ratePerSecond: 100, durationMs: 4000 }), {
      interventions: InterventionLog.from([entry("f", 1000, { kind: "fail-node", nodeId: "lb" })]),
      stepMs: 500,
    });

    expect(result.frames[0]?.classes[0]?.rejected).toBeCloseTo(0, 6);
    expect(result.frames[3]?.classes[0]?.completed).toBe(0);
    expect(result.frames[3]?.nodes.find((node) => node.nodeId === "lb")?.utilization).toBe(0);
  });
});

describe("interventions made while the run goes on", () => {
  it("give the same run as the same interventions in the log from the start", () => {
    const log = InterventionLog.from([scale("up", 5000, 4)]);
    const live = new HybridSession(hot, { stepMs: 250 });
    while (live.timeMs < 5000) {
      live.step();
    }
    live.intervene(scale("up", 5000, 4));

    expect(live.finish()).toEqual(runHybridSimulation(hot, { interventions: log, stepMs: 250 }));
  });

  it("show in the snapshot: the replans and the nodes that are down", () => {
    const session = new HybridSession(hot, { stepMs: 250 });
    session.intervene(entry("f", 0, { kind: "fail-node", nodeId: "other" }));
    session.step();
    const snapshot = session.snapshot();

    expect(snapshot.downNodes).toEqual(["other"]);
    expect(snapshot.replans).toHaveLength(1);
    expect(modeOf(snapshot.modes, "other")).toBe("discrete");
  });

  it("are refused when they refer to a node that does not exist", () => {
    const session = new HybridSession(hot, { stepMs: 250 });

    expect(() => {
      session.intervene(entry("g", 0, { kind: "fail-node", nodeId: "ghost" }));
    }).toThrow();
  });
});

describe("an intervention that is already in the past", () => {
  it("takes effect at the next step, and the log records when", () => {
    const session = new HybridSession(hot, { stepMs: 250 });
    session.step();
    session.step();
    session.step();

    session.intervene(entry("late", 0, { kind: "fail-node", nodeId: "other" }));
    session.step();

    expect(session.snapshot().downNodes).toEqual(["other"]);
    expect(session.interventions.entries[0]?.atVirtualTimeMs).toBe(750);
  });
});

describe("a flow that becomes simulated one by one, with a region that is already going", () => {
  /** A busy database and its neighbors are simulated; the last server is a flow until it is cut down. */
  const crowded = () =>
    webArchitecture({
      ratePerSecond: 800,
      durationMs: 10_000,
      otherReplicas: 8,
      otherCpuTimeMs: 9,
    });
  const cut = () => InterventionLog.from([scale("cut", 4000, 1)]);

  it("keeps the same region going: nothing restarts and nothing is lost", () => {
    const result = runHybridSimulation(crowded(), { interventions: cut(), stepMs: 250 });
    const [replan] = result.replans;

    expect(replan?.changes).toEqual([{ nodeId: "other", from: "fluid", to: "discrete" }]);
    expect(replan?.restartedRegion).toBe(false);
    expect(result.regionSegments).toHaveLength(1);
    const segment = result.regionSegments[0]?.classes[0];
    expect(segment?.arrived).toBe(
      (segment?.completed ?? 0) +
        (segment?.rejected ?? 0) +
        (segment?.timedOut ?? 0) +
        (segment?.failed ?? 0),
    );
  });

  it("begins the node with the work the flow said it had, and no more requests than the workload has", () => {
    const withCut = runHybridSimulation(crowded(), { interventions: cut(), stepMs: 250 });
    const frames = withCut.frames.filter((frame) => frame.startMs >= 4000 && frame.startMs < 5000);
    const other = frames.map((frame) => frame.nodes.find((node) => node.nodeId === "other"));

    expect(other.every((node) => node?.mode === "discrete")).toBe(true);
    // The load of the replicas that were taken away (and nothing else) is on the one that is left.
    expect(
      other.reduce((sum, node) => sum + (node?.utilization ?? 0), 0) / other.length,
    ).toBeGreaterThan(0.6);
    const total = withCut.frames.reduce((sum, frame) => sum + (frame.classes[0]?.requests ?? 0), 0);
    expect(total).toBeCloseTo(800 * 10, 6);
  });

  it("is the same run for the same seed and log, whole or stepped", () => {
    const first = runHybridSimulation(crowded(), { interventions: cut(), stepMs: 250 });
    expect(runHybridSimulation(crowded(), { interventions: cut(), stepMs: 250 })).toEqual(first);
    const session = new HybridSession(crowded(), { interventions: cut(), stepMs: 250 });
    while (session.step() !== null) {
      // Each step is run by `step`.
    }
    expect(session.finish().frames).toEqual(first.frames);
  });

  it("starts a node that is down in the flow down in the region", () => {
    const log = InterventionLog.from([
      entry("fail", 3000, { kind: "fail-node", nodeId: "other" }),
      scale("cut", 4000, 1),
    ]);
    const result = runHybridSimulation(crowded(), { interventions: log, stepMs: 250 });
    const after = result.frames.filter((frame) => frame.startMs >= 4250);
    // Down: nothing it is given is carried.
    expect(
      after.every(
        (frame) => (frame.nodes.find((node) => node.nodeId === "other")?.utilization ?? 1) === 0,
      ),
    ).toBe(true);
    expect(result.replans[1]?.restartedRegion).toBe(false);
  });
});
