import { findPrice, type PriceResource, type PricingCatalog } from "../pricing/pricing-catalog";

/** Hours in a month for turning a price per month into a price per hour: 365 × 24 / 12. */
export const HOURS_PER_MONTH = 730;

/** What something costs and why: a quantity, the price of its unit, and the product. */
export interface CostLine {
  readonly componentId: string;
  /** What the money pays for: a price of the catalog, or an on-premise item. */
  readonly item: PriceResource | "hardware.amortization";
  readonly quantity: number;
  readonly unit: string;
  readonly unitPrice: number;
  /** `quantity` × `unitPrice`, in the currency of the catalog. */
  readonly amount: number;
  readonly currency: string;
}

/** A price the catalog does not have, so the cost of that item is not known. */
export interface MissingPrice {
  readonly componentId: string;
  readonly resource: PriceResource;
  readonly region: string;
}

export interface CostResult {
  readonly lines: readonly CostLine[];
  /** Items left out because the catalog has no price for them: the total is then a floor. */
  readonly missing: readonly MissingPrice[];
}

export const EMPTY_COST: CostResult = { lines: [], missing: [] };

export function mergeCosts(...results: readonly CostResult[]): CostResult {
  return {
    lines: results.flatMap((result) => result.lines),
    missing: results.flatMap((result) => result.missing),
  };
}

/** Prices one item: a line when the catalog has the price, a missing price when it does not. */
export function priceItem(
  catalog: PricingCatalog,
  region: string,
  componentId: string,
  resource: PriceResource,
  quantity: number,
): CostResult {
  if (quantity === 0) {
    return EMPTY_COST;
  }
  const price = findPrice(catalog, resource, region);
  if (price === undefined) {
    return { lines: [], missing: [{ componentId, resource, region }] };
  }
  return {
    lines: [
      {
        componentId,
        item: resource,
        quantity,
        unit: price.unit,
        unitPrice: price.amount,
        amount: quantity * price.amount,
        currency: price.currency,
      },
    ],
    missing: [],
  };
}

/** The sum of the lines. All of them are in the currency of the catalog they came from. */
export function totalOf(result: CostResult): number {
  return result.lines.reduce((sum, line) => sum + line.amount, 0);
}
