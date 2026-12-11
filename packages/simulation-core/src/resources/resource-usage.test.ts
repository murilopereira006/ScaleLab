import { describe, expect, it } from "vitest";
import { createResourceUsage } from "./resource-usage";

describe("createResourceUsage", () => {
  it("computes utilization and status from demand and capacity", () => {
    const usage = createResourceUsage("cpu", 3, { kind: "bounded", value: 4 }, "cores");

    expect(usage).toMatchObject({
      resource: "cpu",
      utilization: 0.75,
      status: "high",
      unit: "cores",
    });
  });

  it("reports saturation when demand exceeds capacity", () => {
    expect(createResourceUsage("cpu", 5, { kind: "bounded", value: 4 }, "cores").status).toBe(
      "saturated",
    );
  });
});
