import type { SloSpec } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { objectivesOf } from "./AdvisorPanelContainer";

const kept = (p95: number, availability: number): SloSpec => ({
  kind: "all",
  id: "advisor-objectives",
  name: "Advisor objectives",
  parts: [
    { kind: "objective", id: "p95", name: "p95", metric: "latency-p95-ms", target: p95 },
    {
      kind: "objective",
      id: "availability",
      name: "availability",
      metric: "availability",
      target: availability,
    },
  ],
});

describe("the objectives a project keeps", () => {
  it("are the defaults while the project keeps none", () => {
    expect(objectivesOf([])).toEqual({ p95Ms: 500, availabilityPercent: 99 });
  });

  it("are read back from the project, without rounding noise on the percentage", () => {
    expect(objectivesOf([kept(250, 0.999)])).toEqual({ p95Ms: 250, availabilityPercent: 99.9 });
  });
});
