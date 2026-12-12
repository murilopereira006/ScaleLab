import { InterventionLog, type Intervention } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { webArchitecture } from "../testing/architectures";
import { HybridSession, runHybridSimulation, type HybridOptions } from "./hybrid-simulation";

const entry = (id: string, atVirtualTimeMs: number, action: object): Intervention =>
  ({ id, atVirtualTimeMs, action }) as unknown as Intervention;

const interventions: readonly Intervention[] = [
  entry("fail-db", 2000, { kind: "fail-node", nodeId: "db" }),
  entry("recover-db", 3500, { kind: "recover-node", nodeId: "db" }),
  entry("scale-up", 5000, { kind: "scale-node-replicas", nodeId: "other", replicas: 4 }),
  entry("scale-down", 7000, { kind: "scale-node-replicas", nodeId: "other", replicas: 1 }),
];

const architecture = (seed: number) =>
  webArchitecture({ ratePerSecond: 3000, dbCores: 64, durationMs: 10_000, otherReplicas: 1, seed });
const options = (log: readonly Intervention[]): HybridOptions => ({
  stepMs: 250,
  interventions: InterventionLog.from(log),
});

describe("reproducibility of a run with interventions", () => {
  const reference = runHybridSimulation(architecture(5), options(interventions));

  it("gives the same result for the same seed and the same log", () => {
    expect(runHybridSimulation(architecture(5), options(interventions))).toEqual(reference);
  });

  it("really involves the interventions: they replanned, kept the region going and lost requests", () => {
    expect(reference.replans.map((replan) => replan.atMs)).toEqual([2000, 3500, 5000, 7000]);
    expect(reference.replans.filter((replan) => replan.restartedRegion)).toHaveLength(0);
    expect(reference.regionSegments).toHaveLength(1);
    expect(reference.classes[0]?.rejected ?? 0).toBeGreaterThan(1000);
  });

  it("does not depend on the order the log was written in", () => {
    expect(runHybridSimulation(architecture(5), options([...interventions].reverse()))).toEqual(
      reference,
    );
  });

  it("gives the same result when the log is saved and read back", () => {
    const saved: unknown = JSON.parse(JSON.stringify(interventions));
    const reloaded = saved as Intervention[];

    expect(runHybridSimulation(architecture(5), options(reloaded))).toEqual(reference);
  });

  it("gives the same result when the interventions are made as the run goes on", () => {
    const session = new HybridSession(architecture(5), { stepMs: 250 });
    const pending = [...InterventionLog.from(interventions).entries];
    while (!session.isDone) {
      while (pending[0] !== undefined && pending[0].atVirtualTimeMs <= session.timeMs) {
        session.intervene(pending.shift() ?? interventions[0] ?? entry("x", 0, {}));
      }
      session.step();
    }

    expect(session.finish()).toEqual(reference);
  });

  it("does not depend on whether the run was looked at along the way", () => {
    const session = new HybridSession(architecture(5), options(interventions));
    while (!session.isDone) {
      session.step();
      JSON.stringify(session.snapshot());
    }

    expect(session.finish()).toEqual(reference);
  });

  it("changes with the seed, and with the log", () => {
    const otherSeed = runHybridSimulation(architecture(6), options(interventions));
    const otherLog = runHybridSimulation(architecture(5), options(interventions.slice(0, 2)));

    expect(otherSeed.regionSegments).not.toEqual(reference.regionSegments);
    expect(otherLog.frames).not.toEqual(reference.frames);
    expect(otherLog.replans).toHaveLength(2);
  });

  it("keeps its frames in step with its totals", () => {
    const requests = reference.frames.reduce(
      (sum, frame) => sum + (frame.classes[0]?.requests ?? 0),
      0,
    );

    expect(reference.classes[0]?.requests).toBeCloseTo(requests, 6);
  });
});
