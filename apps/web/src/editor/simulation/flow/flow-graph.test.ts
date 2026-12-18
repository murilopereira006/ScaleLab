import type { HybridFrame } from "@scalelab/hybrid-engine";
import { describe, expect, it } from "vitest";
import { edgeFlows, placeNodes, positionAddedNodes, type FlowNode } from "./flow-graph";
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

  it("carry into a node that only passes requests on what it forwards", () => {
    const flows = edgeFlows(frame, [
      { id: "in", from: "generator", to: "balancer" },
      { id: "out", from: "balancer", to: "b" },
    ]);
    expect(flows).toEqual({ in: 200, out: 200 });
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

describe("positionAddedNodes", () => {
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);
  const cacheOn = (afterId: string, beforeId: string, id = "cache-live"): FlowNode => ({
    id,
    name: "Cache added live",
    addedLive: { afterId, beforeId },
  });

  it("puts a cache beside the connection it was added on, near the one that calls it", () => {
    const nodes: FlowNode[] = [
      { id: "api", name: "API" },
      { id: "db", name: "DB" },
      cacheOn("api", "db"),
    ];
    const positions = { api: { x: 0, y: 0 }, db: { x: 600, y: 0 } };

    const result = positionAddedNodes(nodes, positions);

    const cache = result["cache-live"];
    expect(cache).toBeDefined();
    if (cache === undefined) {
      return;
    }
    // Between the two in x, and off the line of the connection.
    expect(cache.x).toBeGreaterThan(0);
    expect(cache.x).toBeLessThan(600);
    expect(Math.abs(cache.y)).toBeGreaterThanOrEqual(120);
    expect(near(cache, positions.api)).toBeLessThan(near(cache, positions.db));
    // The project's own positions are not touched.
    expect(result["api"]).toEqual(positions.api);
  });

  it("overlaps no component, even when the first place is taken", () => {
    const nodes: FlowNode[] = [
      { id: "api", name: "API" },
      { id: "db", name: "DB" },
      { id: "other", name: "Other" },
      cacheOn("api", "db"),
    ];
    // Another component sits exactly where the cache would first go.
    const positions = {
      api: { x: 0, y: 0 },
      db: { x: 600, y: 0 },
      other: { x: 240, y: 150 },
    };
    const cache = positionAddedNodes(nodes, positions)["cache-live"];
    expect(cache).toBeDefined();
    if (cache === undefined) {
      return;
    }
    for (const point of Object.values(positions)) {
      const clear = Math.abs(cache.x - point.x) >= 220 || Math.abs(cache.y - point.y) >= 120;
      expect(clear).toBe(true);
    }
  });

  it("places several caches apart from each other, in the same places every time", () => {
    const nodes: FlowNode[] = [
      { id: "api", name: "API" },
      { id: "db", name: "DB" },
      { id: "queue", name: "Queue" },
      cacheOn("api", "db", "cache-1"),
      cacheOn("api", "queue", "cache-2"),
    ];
    const positions = { api: { x: 0, y: 0 }, db: { x: 600, y: 0 }, queue: { x: 0, y: 500 } };

    const first = positionAddedNodes(nodes, positions);
    const again = positionAddedNodes(nodes, positions);

    expect(again).toEqual(first);
    const one = first["cache-1"];
    const two = first["cache-2"];
    expect(one).toBeDefined();
    expect(two).toBeDefined();
    if (one === undefined || two === undefined) {
      return;
    }
    expect(Math.abs(one.x - two.x) >= 220 || Math.abs(one.y - two.y) >= 120).toBe(true);
  });

  it("keeps a cache with the server of its caller, and out of the other servers", () => {
    const nodes: FlowNode[] = [
      { id: "host-a-api", name: "API", hostId: "host-a" },
      { id: "host-a-db", name: "DB", hostId: "host-a" },
      { id: "host-b-web", name: "Web", hostId: "host-b" },
      { id: "host-b-job", name: "Job", hostId: "host-b" },
      cacheOn("host-a-api", "host-a-db"),
    ];
    // Server A is a wide band; server B is just below it.
    const positions = {
      "host-a-api": { x: 0, y: 0 },
      "host-a-db": { x: 800, y: 0 },
      "host-b-web": { x: 0, y: 300 },
      "host-b-job": { x: 400, y: 300 },
    };
    const cache = positionAddedNodes(nodes, positions)["cache-live"];
    expect(cache).toBeDefined();
    if (cache === undefined) {
      return;
    }
    const box = {
      left: cache.x - 110,
      right: cache.x + 110,
      top: cache.y - 60,
      bottom: cache.y + 60,
    };
    // Server B holds x from -150 to 550 and y from 200 to 400 (with its margin).
    const insideB = box.right > -150 && box.left < 550 && box.bottom > 200 && box.top < 400;
    expect(insideB).toBe(false);
  });

  it("leaves a cache out of the result when its caller has no place", () => {
    const nodes: FlowNode[] = [cacheOn("ghost", "db")];
    expect(positionAddedNodes(nodes, { db: { x: 0, y: 0 } })["cache-live"]).toBeUndefined();
  });
});
