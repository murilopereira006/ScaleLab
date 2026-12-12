import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { planModes } from "../planner/mode-planner";
import { webArchitecture } from "../testing/architectures";
import { buildRegion } from "./build-region";

/** A second class with the same path as the first, so that both reach the region. */
function twoClasses(): SimulationInput {
  const base = webArchitecture({ ratePerSecond: 800, durationMs: 10_000 });
  const [first] = base.requestClasses;
  if (first === undefined) {
    throw new Error("No class.");
  }
  return {
    ...base,
    requestClasses: [
      { ...first, id: "alpha" as never, name: "alpha" },
      { ...first, id: "beta" as never, name: "beta" },
    ],
    workload: {
      ...base.workload,
      classMix: [
        { requestClassId: "alpha" as never, weight: 1 },
        { requestClassId: "beta" as never, weight: 1 },
      ],
    },
  };
}

describe("the order of the classes of a region", () => {
  const input = twoClasses();
  const plan = planModes(input);
  const ids = (order: readonly string[]) =>
    buildRegion(input, plan, undefined, order).input.requestClasses.map((entry) => entry.id);

  it("is the order of the input when the region has no order of its own yet", () => {
    expect(ids([])).toEqual(["alpha", "beta"]);
  });

  it("keeps the classes the region had where they were and puts the others after them", () => {
    expect(ids(["beta"])).toEqual(["beta", "alpha"]);
    expect(ids(["beta", "alpha"])).toEqual(["beta", "alpha"]);
  });
});
