import { describe, expect, it } from "vitest";
import { PRICE_RESOURCES, RESOURCE_UNITS } from "../pricing/pricing-catalog";
import { BUILT_IN_CATALOGS, DEFAULT_CATALOG_ID, findCatalog } from "./index";

describe("the catalogs that come with ScaleLab", () => {
  it("are a generic one, one of AWS and one of a homelab, each with its own id", () => {
    expect(BUILT_IN_CATALOGS.map((catalog) => catalog.id)).toEqual([
      "generic",
      "aws-us-east-1",
      "homelab",
    ]);
    expect(findCatalog(DEFAULT_CATALOG_ID)?.kind).toBe("generic");
    expect(findCatalog("nothing")).toBeUndefined();
  });

  it("price compute, storage, network and queues in the cloud and generic ones", () => {
    for (const catalog of BUILT_IN_CATALOGS.filter((entry) => entry.kind !== "on-premise")) {
      const resources = new Set(catalog.prices.map((price) => price.resource));
      for (const resource of PRICE_RESOURCES.filter((entry) => entry !== "power.kwh")) {
        expect(resources.has(resource), `${catalog.id} has ${resource}`).toBe(true);
      }
    }
  });

  it("say where every figure comes from and when it was checked", () => {
    for (const catalog of BUILT_IN_CATALOGS) {
      for (const price of catalog.prices) {
        expect(price.source.name.length).toBeGreaterThan(0);
        expect(price.source.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(price.currency).toBe(catalog.currency);
      }
    }
  });

  it("take the prices of AWS from its official price list, with region, unit and currency", () => {
    const aws = findCatalog("aws-us-east-1");
    expect(aws?.currency).toBe("USD");
    expect(aws?.prices.length).toBeGreaterThan(0);
    for (const price of aws?.prices ?? []) {
      expect(price.region).toBe("us-east-1");
      expect(price.unit).toBe(RESOURCE_UNITS[price.resource]);
      expect(price.source.url).toMatch(/^https:\/\/pricing\.us-east-1\.amazonaws\.com\/offers\//);
      expect(price.source.note).toMatch(/Price List version \d{14}/);
    }
  });

  it("describe the machine and the power of the homelab", () => {
    const homelab = findCatalog("homelab");
    expect(homelab?.onPremise?.hardware.purchasePrice).toBeGreaterThan(0);
    expect(homelab?.onPremise?.power.peakWatts).toBeGreaterThan(
      homelab?.onPremise?.power.idleWatts ?? Infinity,
    );
  });
});
