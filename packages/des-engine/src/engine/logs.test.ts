import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { createDiscreteEventSession } from "./discrete-event-engine";

describe("synthetic event log of a run", () => {
  it("is empty unless asked for", () => {
    const session = createDiscreteEventSession(chainInput({ durationMs: 1000 }));
    session.advanceTo(Number.POSITIVE_INFINITY);
    expect(session.snapshot().logs).toEqual([]);
  });

  it("records rejections and the node they happened at", () => {
    const session = createDiscreteEventSession(
      chainInput({
        maxConcurrency: 1,
        maxQueue: 0,
        cpuTimeMs: 100,
        ratePerSecond: 50,
        durationMs: 2000,
      }),
      { logs: { capacity: 50 } },
    );
    session.advanceTo(Number.POSITIVE_INFINITY);
    const snapshot = session.snapshot();
    const rejected = snapshot.logs.filter((line) => line.code === "call.rejected");

    expect(rejected.length).toBeGreaterThan(0);
    expect(rejected[0]?.nodeId).toBe("api-0");
    expect(new Set(snapshot.logs.map((line) => line.synthetic))).toEqual(new Set([true]));
    expect(snapshot.logs.length).toBeLessThanOrEqual(50);
    expect(snapshot.logsWritten).toBeGreaterThanOrEqual(snapshot.logs.length);
  });

  it("records the failure and the recovery of a node, in order", () => {
    const session = createDiscreteEventSession(
      chainInput({ ratePerSecond: 10, durationMs: 4000 }),
      {
        logs: { capacity: 50 },
      },
    );
    session.advanceTo(1000);
    session.failNode("api-0");
    session.advanceTo(2000);
    session.recoverNode("api-0");
    session.advanceTo(Number.POSITIVE_INFINITY);
    const codes = session
      .snapshot()
      .logs.map((line) => line.code)
      .filter((code) => code.startsWith("node."));

    expect(codes).toEqual(["node.failed", "node.recovered"]);
  });

  it("does not change the results", () => {
    const options = {
      maxConcurrency: 1,
      maxQueue: 2,
      cpuTimeMs: 50,
      ratePerSecond: 40,
      durationMs: 3000,
    };
    const run = (logs?: { capacity: number }) => {
      const session = createDiscreteEventSession(
        chainInput(options),
        logs === undefined ? {} : { logs },
      );
      session.advanceTo(Number.POSITIVE_INFINITY);
      return session.snapshot().classes;
    };
    expect(run({ capacity: 10 })).toEqual(run());
  });
});
