import { analyzeArchitecture } from "@scalelab/analytical-engine";
import { calculateExpectedRequests } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { buildRegion } from "../region/build-region";
import { planModes } from "../planner/mode-planner";
import { webArchitecture } from "../testing/architectures";
import { runHybridSimulation } from "./hybrid-simulation";

describe("a run with nothing busy", () => {
  const input = webArchitecture({ ratePerSecond: 100 });
  const result = runHybridSimulation(input);

  it("is all fluid, with no discrete region", () => {
    expect(result.region).toBeNull();
    expect(result.nodes.every((node) => node.mode === "fluid" && node.source === "estimated")).toBe(
      true,
    );
  });

  it("matches the analytical engine, since that is what the fluid is", () => {
    const analysis = analyzeArchitecture(input);

    expect(result.classes[0]?.meanLatencyMs).toBeCloseTo(
      analysis.classes[0]?.meanLatencyMs ?? 0,
      6,
    );
    expect(result.classes[0]?.requests).toBeCloseTo(
      calculateExpectedRequests(input.workload.profile, 20_000),
      6,
    );
  });
});

describe("a run with a busy database", () => {
  const input = webArchitecture({ ratePerSecond: 800 });
  const result = runHybridSimulation(input);

  it("simulates the busy node and its neighbors request by request, and the rest as a flow", () => {
    const modes = Object.fromEntries(result.nodes.map((node) => [node.nodeId, node.mode]));

    expect(modes).toEqual({
      client: "fluid",
      lb: "fluid",
      api: "discrete",
      db: "discrete",
      other: "fluid",
    });
    expect(result.nodes.find((node) => node.nodeId === "db")?.source).toBe("measured");
    expect(result.nodes.find((node) => node.nodeId === "lb")?.source).toBe("estimated");
    expect(result.region).not.toBeNull();
  });

  it("conserves the requests that enter the region: each ends exactly once", () => {
    const region = result.region?.classes[0];

    expect(
      (region?.completed ?? 0) +
        (region?.rejected ?? 0) +
        (region?.timedOut ?? 0) +
        (region?.failed ?? 0),
    ).toBe(region?.arrived);
    // The region received the requests the workload brings (800 per second for 20 s).
    expect(region?.arrived ?? 0).toBeGreaterThan(0.95 * 16_000);
    expect(region?.arrived ?? 0).toBeLessThan(1.05 * 16_000);
  });

  it("keeps time consistent: contiguous steps that cover the run, in order", () => {
    expect(result.frames[0]?.startMs).toBe(0);
    expect(result.frames.at(-1)?.endMs).toBe(20_000);
    result.frames.slice(1).forEach((frame, index) => {
      expect(frame.startMs).toBe(result.frames[index]?.endMs);
    });
  });

  it("counts every request of the workload in the steps, with the loss taken out of the answered ones", () => {
    const requests = result.frames.reduce(
      (sum, frame) => sum + (frame.classes[0]?.requests ?? 0),
      0,
    );
    const completed = result.frames.reduce(
      (sum, frame) => sum + (frame.classes[0]?.completed ?? 0),
      0,
    );
    const rejected = result.frames.reduce(
      (sum, frame) => sum + (frame.classes[0]?.rejected ?? 0),
      0,
    );

    expect(requests).toBeCloseTo(calculateExpectedRequests(input.workload.profile, 20_000), 6);
    expect(completed + rejected).toBeCloseTo(requests, 6);
  });

  it("adds the time spent in the region to the latency of the class", () => {
    const fluidOnly = runHybridSimulation(webArchitecture({ ratePerSecond: 100 }));

    expect(result.classes[0]?.meanLatencyMs ?? 0).toBeGreaterThan(
      fluidOnly.classes[0]?.meanLatencyMs ?? 0,
    );
  });

  it("does the same thing every time", () => {
    expect(runHybridSimulation(input)).toEqual(result);
  });
});

describe("the region seen by the discrete engine", () => {
  const input = webArchitecture({ ratePerSecond: 800 });
  const region = buildRegion(input, planModes(input));

  it("keeps the discrete steps and what they call", () => {
    expect(region.splits[0]?.firstDiscreteStep).toBe(0);
    expect(region.splits[0]?.regionSteps).toEqual([0, 1, 2]);
  });

  it("turns a fluid node that the region calls into a delay station with the time the models give it", () => {
    const station = region.input.nodes.find((node) => node.id === "other");

    expect(station?.kind).toBe("load-balancer");
    expect(region.delayStations.get("other")).toBeGreaterThan(2);
    expect(region.delayStations.get("other")).toBeLessThan(2.5);
    expect(region.input.requestClasses[0]?.steps.map((step) => step.nodeId)).toEqual([
      "api",
      "db",
      "other",
    ]);
  });

  it("has no arrivals thinned when nothing above it is a cache", () => {
    expect(region.splits[0]?.entryProbability).toBe(1);
  });
});
