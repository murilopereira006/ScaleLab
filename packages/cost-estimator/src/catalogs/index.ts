import { parsePricingCatalog, type PricingCatalog } from "../pricing/pricing-catalog";
import aws from "./aws-us-east-1.json";
import generic from "./generic.json";
import homelab from "./homelab.json";

/**
 * The catalogs that come with ScaleLab, read and checked when the module loads: a figure that
 * does not fit the schema stops the program instead of producing a wrong cost.
 */
export const BUILT_IN_CATALOGS: readonly PricingCatalog[] = [
  parsePricingCatalog(generic),
  parsePricingCatalog(aws),
  parsePricingCatalog(homelab),
];

export const DEFAULT_CATALOG_ID = "generic";

export function findCatalog(id: string): PricingCatalog | undefined {
  return BUILT_IN_CATALOGS.find((catalog) => catalog.id === id);
}
