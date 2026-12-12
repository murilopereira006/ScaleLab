import { InterventionLog, ValidationError, type Intervention } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { cacheAsideInput, chainInput } from "../testing/scenarios";
import { createDiscreteEventSession, runDiscreteEventSimulation } from "./discrete-event-engine";

const entry = (id: string, atVirtualTimeMs: number, action: object): Intervention =>
  ({ id, atVirtualTimeMs, action }) as unknown as Intervention;
const fail = (id: string, at: number) => entry(id, at, { kind: "fail-node", nodeId: "api-0" });
const recover = (id: string, at: number) =>
  entry(id, at, { kind: "recover-node", nodeId: "api-0" });

const input = chainInput({
  ratePerSecond: 100,
  cpuTimeMs: 5,
  durationMs: 10_000,
  arrivalModel: "deterministic",
});

describe("interventions in a run", () => {
  it("apply a failure and a recovery at their virtual time", () => {
    const log = InterventionLog.from([fail("f", 2000), recover("r", 4000)]);

    const result = runDiscreteEventSimulation(input, { interventions: log });

    expect(result.nodes.find((node) => node.nodeId === "api-0")?.downtimeMs).toBeCloseTo(2000, 6);
    expect(result.classes[0]?.failed).toBeGreaterThan(190);
    expect(result.classes[0]?.failed).toBeLessThan(210);
  });

  it("are the same as the failures an option would have described", () => {
    const log = InterventionLog.from([fail("f", 2000), recover("r", 4000)]);

    expect(runDiscreteEventSimulation(input, { interventions: log })).toEqual(
      runDiscreteEventSimulation(input, {
        failures: [{ nodeId: "api-0", atMs: 2000, durationMs: 2000 }],
      }),
    );
  });

  it("give the same result for the same seed and the same log, whatever order the log was written in", () => {
    const forward = InterventionLog.from([fail("f", 2000), recover("r", 4000)]);
    const backward = InterventionLog.from([recover("r", 4000), fail("f", 2000)]);

    expect(runDiscreteEventSimulation(input, { interventions: forward })).toEqual(
      runDiscreteEventSimulation(input, { interventions: backward }),
    );
  });

  it("can be injected now into a run in progress", () => {
    const session = createDiscreteEventSession(input);
    session.advanceTo(2000);
    session.failNode("api-0");
    session.advanceTo(4000);
    session.recoverNode("api-0");
    const result = (() => {
      session.advanceTo(Number.POSITIVE_INFINITY);
      return session.finish();
    })();

    expect(result.nodes.find((node) => node.nodeId === "api-0")?.downtimeMs).toBeGreaterThan(1900);
    expect(result.classes[0]?.failed).toBeGreaterThan(150);
  });

  it("refuse an entry for a node that does not exist, and scaling of a node with no replicas", () => {
    const ghost = InterventionLog.from([entry("g", 10, { kind: "fail-node", nodeId: "ghost" })]);
    const notScalable = InterventionLog.from([
      entry("s", 10, { kind: "scale-node-replicas", nodeId: "client", replicas: 3 }),
    ]);

    expect(() => runDiscreteEventSimulation(input, { interventions: ghost })).toThrow(
      ValidationError,
    );
    expect(() => runDiscreteEventSimulation(input, { interventions: notScalable })).toThrow(
      ValidationError,
    );
  });

  it("refuse a cache that has no place in the path, and accept one that has", () => {
    const cacheInput = cacheAsideInput({ ratePerSecond: 10, durationMs: 1000 });
    const cache = (overrides: object) =>
      InterventionLog.from([
        entry("c", 10, {
          kind: "add-cache",
          nodeId: "extra-cache",
          name: "Cache",
          afterNodeId: "api",
          beforeNodeId: "db",
          cpuTimeMs: 0.1,
          keyspaceSize: 10,
          zipfExponent: 1,
          itemSizeBytes: 1,
          memoryBytes: 10,
          ttlMs: null,
          ...overrides,
        }),
      ]);
    expect(() =>
      runDiscreteEventSimulation(cacheInput, { interventions: cache({ beforeNodeId: "client" }) }),
    ).toThrow(ValidationError);
    expect(() =>
      runDiscreteEventSimulation(cacheInput, { interventions: cache({}) }),
    ).not.toThrow();
  });
});
