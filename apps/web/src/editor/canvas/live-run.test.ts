import type { HybridFrame } from "@scalelab/hybrid-engine";
import { architectureSchema } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { readLiveRun } from "./live-run";

const architecture = architectureSchema.parse({
  name: "Simple monolith",
  nodes: [
    { id: "generator", componentType: "traffic-generator", name: "Clients", config: {} },
    { id: "app", componentType: "application-server", name: "API", config: {} },
    { id: "db", componentType: "sql-database", name: "DB", config: {} },
  ],
  edges: [
    {
      id: "generator-to-app",
      sourceNodeId: "generator",
      sourcePortId: "requests",
      targetNodeId: "app",
      targetPortId: "requests",
    },
  ],
});

const frame: HybridFrame = {
  index: 3,
  startMs: 1500,
  endMs: 2000,
  ratePerSecond: 120,
  nodes: [
    { nodeId: "app", mode: "discrete", arrivals: 60, utilization: 1, rejections: 0, queued: 7 },
    { nodeId: "db", mode: "fluid", arrivals: 0, utilization: 0.1, rejections: 0, queued: 0 },
  ],
  classes: [
    {
      requestClassId: "read",
      requests: 60,
      completed: 48,
      rejected: 12,
      meanLatencyMs: 900,
    },
  ],
};

const carriesLoad = (type: string) => type !== "traffic-generator";

describe("live run on the canvas", () => {
  it("gives each component its load, status and queue in the latest step", () => {
    const run = readLiveRun(architecture, frame, [], carriesLoad);

    expect(run.nodes.get("app")).toEqual({
      utilization: 1,
      status: "saturated",
      queued: 7,
      rejected: 12,
      step: 3,
      isDown: false,
    });
  });

  it("puts the step's lost requests on the bottleneck, and on no other component", () => {
    const run = readLiveRun(architecture, frame, [], carriesLoad);

    expect(run.nodes.get("app")?.rejected).toBe(12);
    expect(run.nodes.get("db")?.rejected).toBe(0);
  });

  it("shows no load on a component that only sends traffic", () => {
    const run = readLiveRun(architecture, frame, [], carriesLoad);

    expect(run.nodes.has("generator")).toBe(false);
  });

  it("marks a component taken down, whatever its last figures were", () => {
    const run = readLiveRun(architecture, frame, ["db"], carriesLoad);

    expect(run.nodes.get("db")?.isDown).toBe(true);
  });

  it("gives the requests per second along each connection", () => {
    const run = readLiveRun(architecture, frame, [], carriesLoad);

    expect(run.edgeRatesPerSecond["generator-to-app"]).toBe(120);
  });
});
