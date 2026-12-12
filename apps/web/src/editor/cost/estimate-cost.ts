import {
  catalogRegions,
  computeCost,
  mergeCosts,
  networkCost,
  onPremiseCost,
  queueCost,
  storageCost,
  totalOf,
  type CostResult,
  type PricingCatalog,
} from "@scalelab/cost-estimator";
import type { ComponentFootprint } from "./cost-footprint";

/** The region of the catalog the estimate is made in when none is chosen: the first it lists. */
export function defaultRegion(catalog: PricingCatalog): string {
  return catalogRegions(catalog)[0] ?? "";
}

/**
 * The cost of one component, with the models its definition names. In a catalog of machines you
 * own, the compute model is the on-premise one (the machine includes its memory and its disk,
 * so storage is not charged on top); in a cloud catalog, the on-premise model does not apply.
 */
export function estimateComponent(
  footprint: ComponentFootprint,
  catalog: PricingCatalog,
  region: string,
  hours: number,
): CostResult {
  const own = catalog.kind === "on-premise";
  const results: CostResult[] = [];
  for (const model of new Set(footprint.models)) {
    if (model === "compute" || model === "on-premise") {
      results.push(
        own
          ? onPremiseCost(
              {
                componentId: footprint.componentId,
                cores: footprint.cores,
                hours,
                averageUtilization: footprint.averageUtilization,
              },
              catalog,
              region,
            )
          : model === "compute"
            ? computeCost(
                {
                  componentId: footprint.componentId,
                  cores: footprint.cores,
                  memoryGib: footprint.memoryGib,
                  hours,
                },
                catalog,
                region,
              )
            : { lines: [], missing: [] },
      );
    } else if (model === "storage" && !own) {
      results.push(
        storageCost(
          {
            componentId: footprint.componentId,
            storageGib: footprint.storageGib,
            provisionedIops: footprint.provisionedIops,
            hours,
          },
          catalog,
          region,
        ),
      );
    } else if (model === "network") {
      results.push(
        networkCost(
          { componentId: footprint.componentId, egressGib: footprint.egressGib },
          catalog,
          region,
        ),
      );
    } else if (model === "queue") {
      results.push(
        queueCost(
          { componentId: footprint.componentId, messages: footprint.messages },
          catalog,
          region,
        ),
      );
    }
  }
  return mergeCosts(...results);
}

/** The cost of every component, and the totals by component and by item. */
export interface CostEstimate {
  readonly result: CostResult;
  readonly total: number;
  readonly currency: string;
  readonly byComponent: readonly {
    readonly componentId: string;
    readonly name: string;
    readonly amount: number;
  }[];
  readonly byItem: readonly { readonly item: string; readonly amount: number }[];
}

export function estimateCosts(
  footprints: readonly ComponentFootprint[],
  catalog: PricingCatalog,
  region: string,
  hours: number,
): CostEstimate {
  const result = mergeCosts(
    ...footprints.map((footprint) => estimateComponent(footprint, catalog, region, hours)),
  );
  const byComponent = footprints
    .map((footprint) => ({
      componentId: footprint.componentId,
      name: footprint.name,
      amount: totalOf({
        lines: result.lines.filter((line) => line.componentId === footprint.componentId),
        missing: [],
      }),
    }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const items = new Map<string, number>();
  for (const line of result.lines) {
    items.set(line.item, (items.get(line.item) ?? 0) + line.amount);
  }
  return {
    result,
    total: totalOf(result),
    currency: catalog.currency,
    byComponent,
    byItem: [...items]
      .map(([item, amount]) => ({ item, amount }))
      .sort((a, b) => b.amount - a.amount),
  };
}
