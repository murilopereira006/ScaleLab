import { z } from "zod";

/**
 * What a service level objective can be about. Each metric says which way is better, so an
 * objective only needs a target.
 */
export const SLO_METRICS = [
  "latency-mean-ms",
  "latency-p50-ms",
  "latency-p95-ms",
  "latency-p99-ms",
  "error-ratio",
  "availability",
  "max-utilization",
  "cost-per-million-requests",
] as const;
export type SloMetric = (typeof SLO_METRICS)[number];

/** `max`: the measured value must not exceed the target. `min`: it must not fall below it. */
export const SLO_DIRECTIONS: Readonly<Record<SloMetric, "max" | "min">> = {
  "latency-mean-ms": "max",
  "latency-p50-ms": "max",
  "latency-p95-ms": "max",
  "latency-p99-ms": "max",
  "error-ratio": "max",
  availability: "min",
  "max-utilization": "max",
  "cost-per-million-requests": "max",
};

/** The unit of the target of each metric, for showing it. */
export const SLO_UNITS: Readonly<Record<SloMetric, "ms" | "ratio" | "cost">> = {
  "latency-mean-ms": "ms",
  "latency-p50-ms": "ms",
  "latency-p95-ms": "ms",
  "latency-p99-ms": "ms",
  "error-ratio": "ratio",
  availability: "ratio",
  "max-utilization": "ratio",
  "cost-per-million-requests": "cost",
};

export interface SloObjective {
  readonly kind: "objective";
  readonly id: string;
  readonly name: string;
  readonly metric: SloMetric;
  /** The value the metric has to reach: in milliseconds, as a ratio from 0 to 1, or as a cost. */
  readonly target: number;
}

export interface SloComposite {
  /** `all`: every part has to hold. `any`: one is enough. */
  readonly kind: "all" | "any";
  readonly id: string;
  readonly name: string;
  readonly parts: readonly SloSpec[];
}

/**
 * A service level objective as a specification: either one objective on one metric, or several
 * put together with "all of" and "any of", which can hold others in turn. The same value is
 * evaluated against any run, so the objectives are data and not code.
 */
export type SloSpec = SloObjective | SloComposite;

const identifier = z.string().min(1);

const objectiveSchema: z.ZodType<SloObjective> = z
  .object({
    kind: z.literal("objective"),
    id: identifier,
    name: z.string().min(1),
    metric: z.enum(SLO_METRICS),
    target: z.number().nonnegative(),
  })
  .readonly()
  .superRefine((objective, context) => {
    const unit = SLO_UNITS[objective.metric];
    if (unit === "ratio" && objective.target > 1) {
      context.addIssue({
        code: "custom",
        path: ["target"],
        message: `The target of ${objective.metric} is a ratio from 0 to 1`,
      });
    }
  });

export const sloSpecSchema: z.ZodType<SloSpec> = z.lazy(() =>
  z.union([
    objectiveSchema,
    z
      .object({
        kind: z.enum(["all", "any"]),
        id: identifier,
        name: z.string().min(1),
        parts: z.array(sloSpecSchema).min(1).readonly(),
      })
      .readonly(),
  ]),
);

/** What a run measured, by metric. A metric the run did not measure is left out. */
export type SloMeasurements = Readonly<Partial<Record<SloMetric, number>>>;

export type SloStatus = "met" | "violated" | "unknown";

export interface SloEvaluation {
  readonly id: string;
  readonly name: string;
  readonly status: SloStatus;
  /** For an objective: what was measured, and the target. */
  readonly measured?: number;
  readonly metric?: SloMetric;
  readonly target?: number;
  /** For a composite: how each part came out. */
  readonly parts?: readonly SloEvaluation[];
}

/**
 * Whether a run met the objective. An objective whose metric was not measured is `unknown`, not
 * met: silence is not compliance. `all` is violated as soon as one part is, `unknown` if none is
 * violated and one is unknown; `any` is met as soon as one part is, `unknown` if none is met and
 * one is unknown.
 */
export function evaluateSlo(spec: SloSpec, measurements: SloMeasurements): SloEvaluation {
  if (spec.kind === "objective") {
    const measured = measurements[spec.metric];
    if (measured === undefined || !Number.isFinite(measured)) {
      return {
        id: spec.id,
        name: spec.name,
        status: "unknown",
        metric: spec.metric,
        target: spec.target,
      };
    }
    const holds =
      SLO_DIRECTIONS[spec.metric] === "max" ? measured <= spec.target : measured >= spec.target;
    return {
      id: spec.id,
      name: spec.name,
      status: holds ? "met" : "violated",
      metric: spec.metric,
      measured,
      target: spec.target,
    };
  }
  const parts = spec.parts.map((part) => evaluateSlo(part, measurements));
  const has = (status: SloStatus) => parts.some((part) => part.status === status);
  let status: SloStatus;
  if (spec.kind === "all") {
    status = has("violated") ? "violated" : has("unknown") ? "unknown" : "met";
  } else {
    status = has("met") ? "met" : has("unknown") ? "unknown" : "violated";
  }
  return { id: spec.id, name: spec.name, status, parts };
}

/** The objectives inside a specification, however deep, in order. */
export function listObjectives(spec: SloSpec): readonly SloObjective[] {
  return spec.kind === "objective" ? [spec] : spec.parts.flatMap(listObjectives);
}
