import type { HybridFrame } from "@scalelab/hybrid-engine";
import { describe, expect, it } from "vitest";
import { summarizeFlow } from "./flow-summary";

const frame: HybridFrame = {
  index: 0,
  startMs: 0,
  endMs: 2000,
  ratePerSecond: 10,
  nodes: [
    { nodeId: "api", mode: "discrete", arrivals: 10, utilization: 1.3, rejections: 2, queued: 6 },
    { nodeId: "db", mode: "fluid", arrivals: 10, utilization: 0.1, rejections: 0, queued: 0 },
  ],
  classes: [],
};
const nodes = [
  { id: "clients", name: "Clients" },
  { id: "api", name: "API" },
  { id: "db", name: "DB" },
];
const edges = [
  { id: "e1", from: "clients", to: "api" },
  { id: "e2", from: "api", to: "db" },
];

describe("flow summary", () => {
  it("counts the saturated and the down components, and where each one sends requests", () => {
    const summary = summarizeFlow(nodes, edges, frame, { e1: 5, e2: 5 }, []);
    expect(summary.timeMs).toBe(2000);
    expect(summary.saturatedCount).toBe(1);
    expect(summary.downCount).toBe(0);
    expect(summary.nodes[1]).toMatchObject({
      name: "API",
      status: "saturated",
      queued: 6,
      simulated: true,
    });
    expect(summary.nodes[1]?.sends).toEqual([{ name: "DB", ratePerSecond: 5 }]);
    expect(summary.nodes[2]?.simulated).toBe(false);
  });

  it("does not count a component that is down as saturated", () => {
    const summary = summarizeFlow(nodes, edges, frame, {}, ["api"]);
    expect(summary.downCount).toBe(1);
    expect(summary.saturatedCount).toBe(0);
  });

  it("has no figures for a component that the step does not mention", () => {
    expect(summarizeFlow(nodes, edges, frame, {}, []).nodes[0]).toMatchObject({
      utilization: 0,
      status: "idle",
    });
  });

  it("says which components were added during the run, and no other", () => {
    const withCache = [
      ...nodes,
      { id: "cache", name: "Cache", addedLive: { afterId: "api", beforeId: "db" } },
    ];
    const summary = summarizeFlow(withCache, edges, frame, {}, []);
    expect(summary.nodes.map((node) => [node.name, node.addedLive])).toEqual([
      ["Clients", false],
      ["API", false],
      ["DB", false],
      ["Cache", true],
    ]);
  });
});
