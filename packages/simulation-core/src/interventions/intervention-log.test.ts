import type { Intervention } from "@scalelab/domain";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { SimulationInput } from "../contracts";
import { InterventionLog, applyScaling, validateInterventions } from "./intervention-log";

const entry = (id: string, atVirtualTimeMs: number, action: Intervention["action"]): Intervention =>
  ({ id, atVirtualTimeMs, action }) as unknown as Intervention;
const fail = (id: string, at: number, nodeId = "api") =>
  entry(id, at, { kind: "fail-node", nodeId } as never);
const recover = (id: string, at: number, nodeId = "api") =>
  entry(id, at, { kind: "recover-node", nodeId } as never);
const scale = (id: string, at: number, replicas: number, nodeId = "api") =>
  entry(id, at, { kind: "scale-node-replicas", nodeId, replicas } as never);

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const input = {
  nodes: [
    { ...base, id: "client", kind: "traffic-generator" },
    {
      ...base,
      id: "api",
      kind: "application-server",
      replicas: 2,
      coresPerReplica: 1,
      maxConcurrencyPerReplica: 5,
      maxQueueLengthPerReplica: 5,
    },
  ],
} as unknown as SimulationInput;

describe("InterventionLog", () => {
  it("orders entries by virtual time and keeps the order of those at the same time", () => {
    const log = InterventionLog.from([
      fail("c", 300),
      fail("a", 100),
      recover("b", 100),
      fail("d", 100),
    ]);

    expect(log.entries.map((item) => item.id)).toEqual(["a", "b", "d", "c"]);
  });

  it("is never changed: adding an entry gives a new log", () => {
    const first = InterventionLog.from([fail("a", 100)]);
    const second = first.append(recover("b", 50));

    expect(first.size).toBe(1);
    expect(second.entries.map((item) => item.id)).toEqual(["b", "a"]);
    expect(InterventionLog.empty.size).toBe(0);
  });

  it("says which entries fall in a stretch of time, without repeating one at the edge", () => {
    const log = InterventionLog.from([fail("a", 100), recover("b", 200), fail("c", 300)]);

    expect(log.between(0, 100).map((item) => item.id)).toEqual(["a"]);
    expect(log.between(100, 250).map((item) => item.id)).toEqual(["b"]);
    expect(log.between(250, 1000).map((item) => item.id)).toEqual(["c"]);
    expect(log.upTo(200).map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("gives the same log for the same entries, whatever order they come in only where time allows", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 1000 }), { maxLength: 20 }), (times) => {
        const entries = times.map((time, index) => fail(`i${String(index)}`, time));
        const log = InterventionLog.from(entries);
        const ordered = log.entries.map((item) => item.atVirtualTimeMs);

        expect(ordered).toEqual([...ordered].sort((a, b) => a - b));
        expect(InterventionLog.from(entries).entries).toEqual(log.entries);
      }),
    );
  });
});

describe("validateInterventions", () => {
  it("accepts entries for nodes that exist", () => {
    expect(
      validateInterventions(input, InterventionLog.from([fail("a", 1), scale("b", 2, 4)])),
    ).toEqual([]);
  });

  it("reports an unknown node, a repeated id and a node that has no replicas", () => {
    const issues = validateInterventions(
      input,
      InterventionLog.from([fail("a", 1, "ghost"), fail("a", 2), scale("c", 3, 2, "client")]),
    );

    expect(issues.map((issue) => issue.code).sort()).toEqual([
      "DUPLICATE_INTERVENTION",
      "NODE_CANNOT_BE_SCALED",
      "UNKNOWN_INTERVENTION_NODE",
    ]);
  });
});

describe("applyScaling", () => {
  it("changes the replicas that the log scaled up to the moment, and nothing else", () => {
    const log = InterventionLog.from([scale("a", 100, 4), scale("b", 300, 8), fail("c", 150)]);

    const nodeOf = (until: number) =>
      applyScaling(input, log, until).nodes.find((node) => node.id === "api");

    expect(nodeOf(50)).toMatchObject({ replicas: 2 });
    expect(nodeOf(200)).toMatchObject({ replicas: 4 });
    expect(nodeOf(400)).toMatchObject({ replicas: 8 });
    expect(applyScaling(input, log, 50)).toBe(input);
  });
});
