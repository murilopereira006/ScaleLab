import { z } from "zod";
import { requestClassIdSchema } from "../request-class";

const positive = z.number().positive();
const nonNegative = z.number().nonnegative();

const constantProfileSchema = z
  .object({
    kind: z.literal("constant"),
    requestsPerSecond: nonNegative,
  })
  .readonly();

const rampProfileSchema = z
  .object({
    kind: z.literal("ramp"),
    startRequestsPerSecond: nonNegative,
    endRequestsPerSecond: nonNegative,
  })
  .readonly();

const spikeProfileSchema = z
  .object({
    kind: z.literal("spike"),
    baseRequestsPerSecond: nonNegative,
    peakRequestsPerSecond: nonNegative,
    spikeStartMs: nonNegative,
    spikeDurationMs: positive,
  })
  .readonly();

const burstProfileSchema = z
  .object({
    kind: z.literal("burst"),
    baseRequestsPerSecond: nonNegative,
    burstRequestsPerSecond: nonNegative,
    burstPeriodMs: positive,
    burstDurationMs: positive,
  })
  .readonly();

/** Shape of the arrival rate over time. Ramps interpolate linearly across the workload duration. */
export const workloadProfileSchema = z.discriminatedUnion("kind", [
  constantProfileSchema,
  rampProfileSchema,
  spikeProfileSchema,
  burstProfileSchema,
]);
export type WorkloadProfile = z.infer<typeof workloadProfileSchema>;

export const ARRIVAL_MODELS = ["poisson", "deterministic"] as const;
export const arrivalModelSchema = z.enum(ARRIVAL_MODELS);
export type ArrivalModel = z.infer<typeof arrivalModelSchema>;

/** Relative share of the traffic that belongs to a request class. Weights are normalized. */
export const requestClassShareSchema = z
  .object({
    requestClassId: requestClassIdSchema,
    weight: positive,
  })
  .readonly();
export type RequestClassShare = z.infer<typeof requestClassShareSchema>;

export const workloadSchema = z
  .object({
    profile: workloadProfileSchema,
    durationMs: positive,
    classMix: z.array(requestClassShareSchema).min(1).readonly(),
    arrivalModel: arrivalModelSchema,
  })
  .readonly()
  .superRefine((workload, context) => {
    const { profile, durationMs } = workload;

    if (profile.kind === "spike" && profile.spikeStartMs + profile.spikeDurationMs > durationMs) {
      context.addIssue({
        code: "custom",
        path: ["profile", "spikeDurationMs"],
        message: "The spike must end before the workload does",
        params: { code: "SPIKE_OUTLIVES_WORKLOAD" },
      });
    }
    if (profile.kind === "burst" && profile.burstDurationMs > profile.burstPeriodMs) {
      context.addIssue({
        code: "custom",
        path: ["profile", "burstDurationMs"],
        message: "A burst cannot last longer than its period",
        params: { code: "BURST_LONGER_THAN_PERIOD" },
      });
    }

    const mixedClassIds = workload.classMix.map((share) => share.requestClassId);
    if (new Set(mixedClassIds).size !== mixedClassIds.length) {
      context.addIssue({
        code: "custom",
        path: ["classMix"],
        message: "Each request class may appear only once in the mix",
        params: { code: "REPEATED_CLASS_IN_MIX" },
      });
    }
  });
export type Workload = z.infer<typeof workloadSchema>;
