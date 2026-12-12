import { z } from "zod";

/** One stretch of the period and how loaded the architecture is during it. */
export const loadSegmentSchema = z
  .object({
    /** Share of the period the stretch lasts, above 0 and at most 1. */
    shareOfPeriod: z.number().gt(0).max(1),
    /** Load during the stretch as a share of the peak of the workload, from 0 to 1. */
    loadFraction: z.number().min(0).max(1),
  })
  .readonly();
export type LoadSegment = z.infer<typeof loadSegmentSchema>;

/** Largest number of stretches a profile of load over the period can have. */
export const MAX_LOAD_SEGMENTS = 8;

/**
 * What the cost estimate assumes where the project does not say, kept with the project so that a
 * saved estimate can be reproduced.
 */
export const costAssumptionsSchema = z
  .object({
    /** Hours of the period the estimate is for. */
    hours: z.number().positive(),
    /** Size of each response sent to a client, in bytes. */
    bytesPerResponse: z.number().positive(),
    /** Memory kept for each core of an application server, worker or database, in GiB. */
    memoryGibPerCore: z.number().nonnegative(),
    /** Cores of the instance that holds a cache. */
    cacheCores: z.number().positive(),
    /** Disk operations per second that come with the storage and are not charged. */
    includedIops: z.number().nonnegative(),
    /** How the load follows the peak of the workload over the period; the shares add up to 1. */
    loadProfile: z.array(loadSegmentSchema).min(1).max(MAX_LOAD_SEGMENTS).readonly(),
  })
  .readonly()
  .superRefine((assumptions, context) => {
    const total = assumptions.loadProfile.reduce((sum, segment) => sum + segment.shareOfPeriod, 0);
    if (Math.abs(total - 1) > 1e-6) {
      context.addIssue({
        code: "custom",
        path: ["loadProfile"],
        message: "The stretches of the load profile must add up to the whole period",
      });
    }
  });
export type CostAssumptions = z.infer<typeof costAssumptionsSchema>;

/** The estimate as it was before the assumptions could be set: the peak, held for a month. */
export const DEFAULT_COST_ASSUMPTIONS: CostAssumptions = {
  hours: 730,
  bytesPerResponse: 10 * 1024,
  memoryGibPerCore: 4,
  cacheCores: 1,
  includedIops: 0,
  loadProfile: [{ shareOfPeriod: 1, loadFraction: 1 }],
};

/** Which price catalog and which assumptions the cost estimate of the project uses. */
export const costSettingsSchema = z
  .object({
    catalogId: z.string().min(1),
    /** A region of the catalog, or null for the first it lists. */
    region: z.string().min(1).nullable(),
    assumptions: costAssumptionsSchema,
  })
  .readonly();
export type CostSettings = z.infer<typeof costSettingsSchema>;

/** The average load of the period, as a share of the peak: what the profile says on the whole. */
export function averageLoadFraction(assumptions: Pick<CostAssumptions, "loadProfile">): number {
  return assumptions.loadProfile.reduce(
    (sum, segment) => sum + segment.shareOfPeriod * segment.loadFraction,
    0,
  );
}
