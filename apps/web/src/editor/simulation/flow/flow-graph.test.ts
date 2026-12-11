import type { HybridFrame } from "@scalelab/hybrid-engine";
import { describe, expect, it } from "vitest";
import { edgeFlows, placeNodes } from "./flow-graph";
import { ParticleSystem } from "./particles";

const nodes = [
  { id: "a", name: "A" },
  { id: "b", name: "B" },
];

describe("flow layout", () => {
  it("keeps the arrangement of the editor, fitted to the canvas", () => {
    const placed = placeNodes(nodes, { a: { x: 0, y: 0 }, b: { x: 400, y: 0 } }, 500, 300, 50);
    expect(placed[0]?.x).toBeCloseTo(50, 6);
    expect(placed[1]?.x).toBeCloseTo(450, 6);
    expect(placed[0]?.y).toBeCloseTo(placed[1]?.y ?? -1, 6);
  });

  it("puts nodes without positions on a row", () => {
    const placed = placeNodes(nodes, {}, 500, 300, 50);
    expect(placed.map((node) => node.y)).toEqual([150, 150]);
    expect(placed[0]?.x).toBeLessThan(placed[1]?.x ?? 0);
  });
});

describe("edge flows", () => {
  const frame: HybridFrame = {
    index: 0,
    startMs: 0,
    endMs: 500,
    ratePerSecond: 100,
    nodes: [
      { nodeId: "b", mode: "discrete", arrivals: 100, utilization: 0.4, rejections: 0, queued: 0 },
    ],
    classes: [],
  };

  it("share the arrivals of a node among its incoming connections", () => {
    const flows = edgeFlows(frame, [
      { id: "e1", from: "a", to: "b" },
      { id: "e2", from: "c", to: "b" },
    ]);
    expect(flows).toEqual({ e1: 100, e2: 100 });
    expect(edgeFlows(frame, [{ id: "e1", from: "a", to: "b" }])).toEqual({ e1: 200 });
  });

  it("are zero toward a node that is not in the step, and empty without a step", () => {
    expect(edgeFlows(frame, [{ id: "e", from: "a", to: "z" }])).toEqual({ e: 0 });
    expect(edgeFlows(undefined, [{ id: "e", from: "a", to: "z" }])).toEqual({});
  });
});

describe("particle system", () => {
  function settle(system: ParticleSystem, ms = 3000) {
    for (let elapsed = 0; elapsed < ms; elapsed += 16) {
      system.advance(16);
    }
  }

  it("spawns in proportion to the flow while every particle stands for one request", () => {
    const slow = new ParticleSystem();
    slow.setFlow({ e: 10 }, 1);
    settle(slow);
    const fast = new ParticleSystem();
    fast.setFlow({ e: 20 }, 1);
    settle(fast);

    expect(slow.requestsPerParticle).toBe(1);
    expect(fast.count / slow.count).toBeCloseTo(2, 0);
  });

  it("samples instead of drawing everything once the flow passes the budget", () => {
    const system = new ParticleSystem({ maxParticles: 100 });
    system.setFlow({ e: 10_000 }, 1);
    settle(system);

    expect(system.count).toBeLessThanOrEqual(100);
    expect(system.requestsPerParticle).toBeGreaterThan(50);
  });

  it("splits the particles among connections by their share of the flow", () => {
    const system = new ParticleSystem();
    system.setFlow({ big: 30, small: 10 }, 1);
    settle(system);
    const count = (id: string) => system.particles().filter((p) => p.edgeId === id).length;
    expect(count("big") / count("small")).toBeCloseTo(3, 0);
  });

  it("is deterministic and drops particles that arrived", () => {
    const run = () => {
      const system = new ParticleSystem();
      system.setFlow({ e: 15 }, 2);
      settle(system, 2000);
      return system.particles();
    };
    expect(run()).toEqual(run());
    const system = new ParticleSystem();
    system.setFlow({ e: 15 }, 1);
    settle(system);
    system.setFlow({ e: 0 }, 1);
    settle(system, 2000);
    expect(system.count).toBe(0);
  });

  it("keeps working when the speed is unbounded", () => {
    const system = new ParticleSystem({ maxParticles: 50 });
    system.setFlow({ e: 100 }, Number.POSITIVE_INFINITY);
    settle(system);
    expect(system.count).toBeLessThanOrEqual(50);
    expect(Number.isFinite(system.requestsPerParticle)).toBe(true);
  });
});
