import { DEFAULT_COST_ASSUMPTIONS } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { resolveCostSettings } from "./resolve-cost-settings";

describe("the cost settings of a project", () => {
  it("are the default catalog, its first region and the default assumptions when the project keeps none", () => {
    const settings = resolveCostSettings(null);
    expect(settings.catalog?.id).toBe(settings.catalogId);
    expect(settings.assumptions).toBe(DEFAULT_COST_ASSUMPTIONS);
    expect(settings.region).not.toBe("");
  });

  it("keep the region of the project when the catalog has it, and the first otherwise", () => {
    const assumptions = DEFAULT_COST_ASSUMPTIONS;
    expect(
      resolveCostSettings({ catalogId: "aws-us-east-1", region: "us-east-1", assumptions }).region,
    ).toBe("us-east-1");
    expect(
      resolveCostSettings({ catalogId: "aws-us-east-1", region: "mars-1", assumptions }).region,
    ).toBe("us-east-1");
  });

  it("have no catalog when the project names one ScaleLab does not have", () => {
    const settings = resolveCostSettings({
      catalogId: "nowhere",
      region: null,
      assumptions: DEFAULT_COST_ASSUMPTIONS,
    });
    expect(settings.catalog).toBeUndefined();
    expect(settings.region).toBe("");
  });
});
