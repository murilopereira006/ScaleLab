import { ValidationError } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import {
  RESOURCE_UNITS,
  catalogRegions,
  findPrice,
  parsePricingCatalog,
  type PriceResource,
} from "./pricing-catalog";

const source = { name: "Example list", url: "https://example.com/prices", checkedOn: "2026-12-01" };
const price = (resource: PriceResource, amount: number, region = "region-a") => ({
  resource,
  unit: RESOURCE_UNITS[resource],
  amount,
  currency: "USD",
  region,
  source,
});
const catalog = (overrides: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  id: "example",
  name: "Example",
  kind: "cloud",
  description: "A catalog for the tests.",
  version: 1,
  currency: "USD",
  effectiveDate: "2026-12-01",
  prices: [price("compute.core-hour", 0.04), price("network.egress-gib", 0.09)],
  ...overrides,
});

describe("pricing catalog schema", () => {
  it("reads a catalog whose prices say their unit, region, currency, source and date", () => {
    const parsed = parsePricingCatalog(catalog());
    const entry = findPrice(parsed, "compute.core-hour", "region-a");

    expect(entry).toMatchObject({
      unit: "core-hour",
      amount: 0.04,
      currency: "USD",
      region: "region-a",
      source: { name: "Example list", checkedOn: "2026-12-01" },
    });
    expect(findPrice(parsed, "storage.gib-month", "region-a")).toBeUndefined();
    expect(findPrice(parsed, "compute.core-hour", "elsewhere")).toBeUndefined();
  });

  it("lists the regions it has prices for", () => {
    const parsed = parsePricingCatalog(
      catalog({
        prices: [
          price("compute.core-hour", 0.04, "a"),
          price("compute.core-hour", 0.05, "b"),
          price("network.egress-gib", 0.09, "a"),
        ],
      }),
    );
    expect(catalogRegions(parsed)).toEqual(["a", "b"]);
  });

  it.each([
    [
      "a unit that does not belong to the resource",
      { prices: [{ ...price("compute.core-hour", 1), unit: "gib" }] },
    ],
    [
      "a price in another currency than the catalog",
      { prices: [{ ...price("compute.core-hour", 1), currency: "EUR" }] },
    ],
    ["a negative price", { prices: [price("compute.core-hour", -1)] }],
    [
      "the same resource twice in a region",
      { prices: [price("power.kwh", 1), price("power.kwh", 2)] },
    ],
    ["a date that is not a date", { effectiveDate: "yesterday" }],
    ["a currency that is not a code", { currency: "dollars" }],
    ["an id with spaces", { id: "My catalog" }],
    ["an on-premise catalog without its profile", { kind: "on-premise" }],
    ["a version of zero", { version: 0 }],
  ])("refuses %s", (_name, overrides) => {
    expect(() => parsePricingCatalog(catalog(overrides))).toThrow(ValidationError);
  });

  it("says where each problem is", () => {
    expect(() =>
      parsePricingCatalog(catalog({ prices: [{ ...price("compute.core-hour", 1), unit: "gib" }] })),
    ).toThrow(
      expect.objectContaining({
        issues: [expect.objectContaining({ path: ["prices", 0, "unit"] })],
      }),
    );
  });

  it("accepts an on-premise catalog with its hardware and power", () => {
    const parsed = parsePricingCatalog(
      catalog({
        kind: "on-premise",
        prices: [price("power.kwh", 0.15)],
        onPremise: {
          hardware: {
            name: "Small server",
            purchasePrice: 1200,
            lifetimeYears: 5,
            cores: 8,
            memoryGib: 32,
          },
          power: { idleWatts: 40, peakWatts: 160, pue: 1.1 },
          source,
        },
      }),
    );
    expect(parsed.onPremise?.hardware.residualValue).toBe(0);
  });
});
