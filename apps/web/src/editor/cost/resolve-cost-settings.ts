import {
  BUILT_IN_CATALOGS,
  DEFAULT_CATALOG_ID,
  catalogRegions,
  type PricingCatalog,
} from "@scalelab/cost-estimator";
import {
  DEFAULT_COST_ASSUMPTIONS,
  type CostAssumptions,
  type CostSettings,
} from "@scalelab/domain";
import { defaultRegion } from "./estimate-cost";

/** What the cost estimate of a project is made with: the catalog, the region and the assumptions. */
export interface ResolvedCostSettings {
  /** Undefined only when the catalog the project names is not one ScaleLab has. */
  readonly catalog: PricingCatalog | undefined;
  readonly catalogId: string;
  readonly region: string;
  readonly assumptions: CostAssumptions;
}

/**
 * The settings a project keeps, or the defaults for what it does not say: the default catalog,
 * the first region it lists and the default assumptions. A region the catalog does not have is
 * replaced by its first, so a stale setting cannot price nothing.
 */
export function resolveCostSettings(settings: CostSettings | null): ResolvedCostSettings {
  const catalogId = settings?.catalogId ?? DEFAULT_CATALOG_ID;
  const catalog = BUILT_IN_CATALOGS.find((entry) => entry.id === catalogId);
  const chosen = settings?.region ?? null;
  const region =
    catalog === undefined
      ? ""
      : chosen !== null && catalogRegions(catalog).includes(chosen)
        ? chosen
        : defaultRegion(catalog);
  return {
    catalog,
    catalogId,
    region,
    assumptions: settings?.assumptions ?? DEFAULT_COST_ASSUMPTIONS,
  };
}
