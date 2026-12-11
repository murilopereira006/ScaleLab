import type { NodeMetrics, ResourceUsage } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { createResourceUsage } from "../capacity";
import {
  calculateHeadroom,
  detectBottleneck,
  findWorstResource,
  summarizeNodeStatus,
} from "./bottleneck";

const usage = (
  resource: ResourceUsage["resource"],
  demand: number,
  capacity: number,
): ResourceUsage =>
  createResourceUsage(resource, demand, { kind: "bounded", value: capacity }, "units");

const node = (nodeId: string, resources: ResourceUsage[]): NodeMetrics => ({
  nodeId,
  arrivalRatePerSecond: 1,
  resources,
  ...summarizeNodeStatus(resources),
});

describe("findWorstResource and summarizeNodeStatus", () => {
  it("picks the most loaded resource of a node", () => {
    const resources = [
      usage("cpu", 1, 4),
      usage("connections", 90, 100),
      usage("disk-iops", 10, 100),
    ];

    expect(findWorstResource(resources)?.resource).toBe("connections");
    expect(summarizeNodeStatus(resources)).toEqual({
      worstResource: "connections",
      status: "high",
    });
  });

  it("calls a node idle when none of its resources carries load", () => {
    expect(summarizeNodeStatus([usage("cpu", 0, 4)])).toEqual({
      worstResource: null,
      status: "idle",
    });
    expect(summarizeNodeStatus([])).toEqual({ worstResource: null, status: "idle" });
  });

  it("reports saturation when a resource is over capacity", () => {
    expect(summarizeNodeStatus([usage("cpu", 5, 4)]).status).toBe("saturated");
  });
});

describe("detectBottleneck", () => {
  it("names the node and the resource with the highest utilization in the architecture", () => {
    const nodes = [
      node("api", [usage("cpu", 2, 4), usage("concurrency", 10, 100)]),
      node("db", [usage("cpu", 1, 4), usage("connections", 60, 100)]),
    ];

    expect(detectBottleneck(nodes)).toEqual({
      nodeId: "db",
      resource: "connections",
      utilization: 0.6,
    });
  });

  it("is null when nothing carries load", () => {
    expect(detectBottleneck([node("api", [usage("cpu", 0, 4)])])).toBeNull();
  });

  it("prefers the first node in a tie", () => {
    const nodes = [node("a", [usage("cpu", 2, 4)]), node("b", [usage("cpu", 2, 4)])];

    expect(detectBottleneck(nodes)?.nodeId).toBe("a");
  });
});

describe("calculateHeadroom", () => {
  it("says how much the rate can grow before the bottleneck saturates", () => {
    const headroom = calculateHeadroom(100, { nodeId: "db", resource: "cpu", utilization: 0.25 });

    expect(headroom.factor).toBeCloseTo(4, 12);
    expect(headroom.maxSustainableRatePerSecond).toBeCloseTo(400, 10);
  });

  it("shows no room when the bottleneck is already saturated", () => {
    expect(calculateHeadroom(100, { nodeId: "db", resource: "cpu", utilization: 2 }).factor).toBe(
      0.5,
    );
  });

  it("has nothing to say without load or when the bottleneck is infinite", () => {
    expect(calculateHeadroom(100, null)).toEqual({
      maxSustainableRatePerSecond: null,
      factor: null,
    });
    expect(
      calculateHeadroom(0, { nodeId: "a", resource: "cpu", utilization: 1 }).factor,
    ).toBeNull();
    expect(
      calculateHeadroom(100, {
        nodeId: "a",
        resource: "cpu",
        utilization: Number.POSITIVE_INFINITY,
      }).factor,
    ).toBeNull();
  });
});

describe("detectBottleneck with infinite figures", () => {
  it("reports a resource with a finite figure before one that is infinite because of a dependency", () => {
    const nodes = [
      node("api", [usage("concurrency", Number.POSITIVE_INFINITY, 100)]),
      node("db", [usage("cpu", 5, 4)]),
    ];

    expect(detectBottleneck(nodes)).toEqual({ nodeId: "db", resource: "cpu", utilization: 1.25 });
  });

  it("still reports an infinite one when nothing else carries load", () => {
    const nodes = [node("api", [usage("concurrency", Number.POSITIVE_INFINITY, 100)])];

    expect(detectBottleneck(nodes)?.nodeId).toBe("api");
  });
});
