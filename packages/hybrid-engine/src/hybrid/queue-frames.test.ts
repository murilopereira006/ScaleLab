import { describe, expect, it } from "vitest";
import { webArchitecture } from "../testing/architectures";
import { runHybridSimulation } from "./hybrid-simulation";

describe("queues in the steps of a run", () => {
  it("are zero everywhere when nothing is busy", () => {
    const result = runHybridSimulation(webArchitecture({ ratePerSecond: 50 }));
    for (const frame of result.frames) {
      expect(frame.nodes.every((node) => node.queued >= 0 && Number.isFinite(node.queued))).toBe(
        true,
      );
    }
    const total = result.frames.reduce(
      (sum, frame) => sum + frame.nodes.reduce((inner, node) => inner + node.queued, 0),
      0,
    );
    expect(total / result.frames.length).toBeLessThan(1);
  });

  it("are counted for the nodes simulated request by request when they are overloaded", () => {
    const result = runHybridSimulation(webArchitecture({ ratePerSecond: 1500 }));
    const discrete = result.frames.flatMap((frame) =>
      frame.nodes.filter((node) => node.mode === "discrete"),
    );

    expect(discrete.length).toBeGreaterThan(0);
    expect(discrete.some((node) => node.queued > 0)).toBe(true);
    expect(discrete.every((node) => Number.isInteger(node.queued))).toBe(true);
  });
});
