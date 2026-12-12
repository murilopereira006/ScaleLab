import type { PricingCatalog } from "../pricing/pricing-catalog";
import { HOURS_PER_MONTH, mergeCosts, priceItem, type CostResult } from "./cost-line";

/** The capacity a component keeps provisioned for the period, whether it is busy or not. */
export interface ComputeUsage {
  readonly componentId: string;
  /** Cores provisioned in all: replicas times cores of each. */
  readonly cores: number;
  /** Memory provisioned in all, in GiB. */
  readonly memoryGib: number;
  /** How long the capacity is kept, in hours. */
  readonly hours: number;
}

export interface StorageUsage {
  readonly componentId: string;
  /** Storage provisioned, in GiB. */
  readonly storageGib: number;
  /** Disk operations per second provisioned beyond what the storage price already includes. */
  readonly provisionedIops: number;
  readonly hours: number;
}

/**
 * Compute is charged for the time capacity is kept, not for the time it is used: cores and
 * memory that are provisioned cost the same idle or busy, which is how a rented instance bills.
 */
export function computeCost(
  usage: ComputeUsage,
  catalog: PricingCatalog,
  region: string,
): CostResult {
  return mergeCosts(
    priceItem(catalog, region, usage.componentId, "compute.core-hour", usage.cores * usage.hours),
    priceItem(
      catalog,
      region,
      usage.componentId,
      "compute.memory-gib-hour",
      usage.memoryGib * usage.hours,
    ),
  );
}

/** Storage is charged for the capacity (GiB and IOPS) kept for the months of the period. */
export function storageCost(
  usage: StorageUsage,
  catalog: PricingCatalog,
  region: string,
): CostResult {
  const months = usage.hours / HOURS_PER_MONTH;
  return mergeCosts(
    priceItem(catalog, region, usage.componentId, "storage.gib-month", usage.storageGib * months),
    priceItem(
      catalog,
      region,
      usage.componentId,
      "storage.iops-month",
      usage.provisionedIops * months,
    ),
  );
}
