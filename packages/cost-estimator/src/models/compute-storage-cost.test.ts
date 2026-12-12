import { describe, expect, it } from "vitest";
import { findCatalog } from "../catalogs";
import { parsePricingCatalog } from "../pricing/pricing-catalog";
import { HOURS_PER_MONTH, totalOf } from "./cost-line";
import { computeCost, storageCost } from "./compute-storage-cost";

const catalog = findCatalog("generic");
if (catalog === undefined) {
  throw new Error("The generic catalog is missing.");
}
// 0.04 per core-hour, 0.005 per GiB-hour, 0.10 per GiB-month, 0.005 per IOPS-month.

describe("compute cost", () => {
  it("charges the cores and the memory kept for the time, by the unit price of each", () => {
    const result = computeCost(
      { componentId: "api", cores: 4, memoryGib: 16, hours: 730 },
      catalog,
      "generic",
    );

    expect(result.missing).toEqual([]);
    expect(result.lines.map((line) => [line.item, line.quantity, line.unit, line.amount])).toEqual([
      ["compute.core-hour", 2920, "core-hour", 116.8],
      ["compute.memory-gib-hour", 11_680, "gib-hour", 58.4],
    ]);
    expect(totalOf(result)).toBeCloseTo(175.2, 9);
  });

  it("costs the same idle or busy, and twice as much for twice the time or the capacity", () => {
    const base = totalOf(
      computeCost({ componentId: "a", cores: 2, memoryGib: 8, hours: 10 }, catalog, "generic"),
    );
    expect(
      totalOf(
        computeCost({ componentId: "a", cores: 2, memoryGib: 8, hours: 20 }, catalog, "generic"),
      ),
    ).toBeCloseTo(2 * base, 9);
    expect(
      totalOf(
        computeCost({ componentId: "a", cores: 4, memoryGib: 16, hours: 10 }, catalog, "generic"),
      ),
    ).toBeCloseTo(2 * base, 9);
  });

  it("has no line for what is not provisioned", () => {
    const result = computeCost(
      { componentId: "a", cores: 0, memoryGib: 0, hours: 5 },
      catalog,
      "generic",
    );
    expect(result.lines).toEqual([]);
    expect(result.missing).toEqual([]);
  });

  it("says which price is missing instead of guessing it", () => {
    const partial = parsePricingCatalog({
      ...catalog,
      prices: catalog.prices.filter((price) => price.resource !== "compute.memory-gib-hour"),
    });
    const result = computeCost(
      { componentId: "api", cores: 1, memoryGib: 2, hours: 1 },
      partial,
      "generic",
    );

    expect(result.lines).toHaveLength(1);
    expect(result.missing).toEqual([
      { componentId: "api", resource: "compute.memory-gib-hour", region: "generic" },
    ]);
  });

  it("finds no price in a region the catalog does not have", () => {
    const result = computeCost(
      { componentId: "api", cores: 1, memoryGib: 1, hours: 1 },
      catalog,
      "mars",
    );
    expect(result.lines).toEqual([]);
    expect(result.missing).toHaveLength(2);
  });
});

describe("storage cost", () => {
  it("charges the GiB and the IOPS by the month", () => {
    const result = storageCost(
      { componentId: "db", storageGib: 500, provisionedIops: 3000, hours: HOURS_PER_MONTH * 2 },
      catalog,
      "generic",
    );

    expect(result.lines.map((line) => [line.item, line.quantity, line.amount])).toEqual([
      ["storage.gib-month", 1000, 100],
      ["storage.iops-month", 6000, 30],
    ]);
  });

  it("charges nothing for IOPS that are not provisioned", () => {
    const result = storageCost(
      { componentId: "db", storageGib: 10, provisionedIops: 0, hours: 730 },
      catalog,
      "generic",
    );
    expect(result.lines.map((line) => line.item)).toEqual(["storage.gib-month"]);
  });
});
