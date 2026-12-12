import { createValidationErrorFromZod } from "@scalelab/domain";
import { z } from "zod";

/**
 * What a price is a price of. Each resource is charged in one unit, so a catalog cannot say
 * "per hour" where a cost model needs "per month": the unit is part of the entry and is checked
 * against the resource.
 */
export const PRICE_RESOURCES = [
  "compute.core-hour",
  "compute.memory-gib-hour",
  "storage.gib-month",
  "storage.iops-month",
  "network.egress-gib",
  "queue.million-messages",
  "power.kwh",
] as const;
export type PriceResource = (typeof PRICE_RESOURCES)[number];

export const PRICE_UNITS = [
  "core-hour",
  "gib-hour",
  "gib-month",
  "iops-month",
  "gib",
  "million-messages",
  "kwh",
] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];

/** The unit each resource is charged in. */
export const RESOURCE_UNITS: Readonly<Record<PriceResource, PriceUnit>> = {
  "compute.core-hour": "core-hour",
  "compute.memory-gib-hour": "gib-hour",
  "storage.gib-month": "gib-month",
  "storage.iops-month": "iops-month",
  "network.egress-gib": "gib",
  "queue.million-messages": "million-messages",
  "power.kwh": "kwh",
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date as YYYY-MM-DD");
const currency = z.string().regex(/^[A-Z]{3}$/, "Use a three-letter currency code, like USD");
const nonNegative = z.number().nonnegative();
const positive = z.number().positive();

/** Where a figure comes from, and when it was last checked by hand. */
export const priceSourceSchema = z
  .object({
    name: z.string().min(1),
    url: z.url().optional(),
    /** Day the figure was last checked against its source. */
    checkedOn: isoDate,
    note: z.string().optional(),
  })
  .readonly();
export type PriceSource = z.infer<typeof priceSourceSchema>;

export const priceEntrySchema = z
  .object({
    resource: z.enum(PRICE_RESOURCES),
    unit: z.enum(PRICE_UNITS),
    /** Price of one unit of the resource, in the currency of the catalog. */
    amount: nonNegative,
    currency,
    region: z.string().min(1),
    source: priceSourceSchema,
  })
  .readonly();
export type PriceEntry = z.infer<typeof priceEntrySchema>;

/**
 * What it costs to own and run the machines yourself, instead of renting them: the purchase
 * price spread over the years they are used, and the power they draw.
 */
export const onPremiseProfileSchema = z
  .object({
    hardware: z
      .object({
        name: z.string().min(1),
        purchasePrice: nonNegative,
        /** Years of use over which the price is spread. */
        lifetimeYears: positive,
        /** What the machine is worth at the end, which is not spent. */
        residualValue: nonNegative.default(0),
        cores: positive,
        memoryGib: positive,
      })
      .readonly(),
    power: z
      .object({
        /** Watts the whole machine draws doing nothing, and with every core busy. */
        idleWatts: nonNegative,
        peakWatts: nonNegative,
        /** Power usage effectiveness: what the room needs in total for each watt the machine uses. */
        pue: z.number().min(1),
      })
      .readonly(),
    source: priceSourceSchema,
  })
  .readonly();
export type OnPremiseProfile = z.infer<typeof onPremiseProfileSchema>;

export const CATALOG_KINDS = ["generic", "cloud", "on-premise"] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

export const PRICING_CATALOG_SCHEMA_VERSION = 1;

/**
 * A set of prices for one provider or one kind of environment, kept in the repository and
 * updated by hand. Nothing here is fetched from a service: every figure says where it came from
 * and when it was last checked.
 */
export const pricingCatalogSchema = z
  .object({
    schemaVersion: z.literal(PRICING_CATALOG_SCHEMA_VERSION),
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase words joined by hyphens"),
    name: z.string().min(1),
    kind: z.enum(CATALOG_KINDS),
    description: z.string().min(1),
    /** Version of the figures of this catalog, bumped when any of them changes. */
    version: z.number().int().positive(),
    currency,
    /** Day the figures take effect. */
    effectiveDate: isoDate,
    prices: z.array(priceEntrySchema).readonly(),
    /** Only for an on-premise catalog. */
    onPremise: onPremiseProfileSchema.optional(),
  })
  .readonly()
  .superRefine((catalog, context) => {
    const seen = new Set<string>();
    catalog.prices.forEach((price, index) => {
      if (price.unit !== RESOURCE_UNITS[price.resource]) {
        context.addIssue({
          code: "custom",
          path: ["prices", index, "unit"],
          message: `${price.resource} is charged in ${RESOURCE_UNITS[price.resource]}, not ${price.unit}`,
        });
      }
      if (price.currency !== catalog.currency) {
        context.addIssue({
          code: "custom",
          path: ["prices", index, "currency"],
          message: `The price is in ${price.currency} and the catalog in ${catalog.currency}`,
        });
      }
      const key = `${price.resource}@${price.region}`;
      if (seen.has(key)) {
        context.addIssue({
          code: "custom",
          path: ["prices", index],
          message: `${price.resource} already has a price for ${price.region}`,
        });
      }
      seen.add(key);
    });
    if (catalog.kind === "on-premise" && catalog.onPremise === undefined) {
      context.addIssue({
        code: "custom",
        path: ["onPremise"],
        message: "An on-premise catalog needs its hardware and power profile",
      });
    }
  });
export type PricingCatalog = z.infer<typeof pricingCatalogSchema>;

/** @throws ValidationError, with the place of each problem, when the catalog is not valid. */
export function parsePricingCatalog(input: unknown): PricingCatalog {
  const result = pricingCatalogSchema.safeParse(input);
  if (!result.success) {
    throw createValidationErrorFromZod("The pricing catalog is not valid", result.error);
  }
  return result.data;
}

/** The price of a resource in a region, or undefined when the catalog has none. */
export function findPrice(
  catalog: PricingCatalog,
  resource: PriceResource,
  region: string,
): PriceEntry | undefined {
  return catalog.prices.find((price) => price.resource === resource && price.region === region);
}

/** The regions a catalog has prices for, in the order they first appear. */
export function catalogRegions(catalog: PricingCatalog): readonly string[] {
  return [...new Set(catalog.prices.map((price) => price.region))];
}
