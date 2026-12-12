import {
  ExecutionError,
  evaluateSlo,
  type SloEvaluation,
  type SloMeasurements,
  type SloSpec,
} from "@scalelab/domain";
import type { SimulationInput } from "@scalelab/simulation-core";
import { createApplyGraphPatchCommand, type GraphPatch } from "../graph-patch";
import type { ProjectDraft } from "../project-draft";
import { mapGraphToSimulationInput } from "../simulation-input";

/** What a run of one architecture is reduced to, to compare it with another. */
export interface RunSummary {
  readonly arrivedRequests: number;
  readonly successfulRequests: number;
  readonly meanLatencyMs: number | null;
  /**
   * Percentiles of the latency of the whole path, which only a run that simulates every request
   * from start to end can measure: null when part of the path is a flow (the run then has only a
   * mean, estimated for that part). A percentile of one part of the path is never given here as
   * if it were the percentile of the architecture.
   */
  readonly p95LatencyMs: number | null;
  readonly p99LatencyMs: number | null;
  /** `measured`: the percentiles come from simulating every request; `unavailable`: they do not exist for this run. */
  readonly percentiles: "measured" | "unavailable";
  /** Utilization of the most loaded resource of the architecture. */
  readonly maxUtilization: number | null;
}

/** What the architecture costs for a period, in one currency. */
export interface CostSummary {
  readonly period: number;
  readonly currency: string;
  readonly perMillionSuccessfulRequests: number | null;
}

/** What the experiment needs from outside: an engine to run, and a way to price. */
export interface ExperimentDependencies {
  /** Runs the architecture and summarizes it. The same input must always give the same summary. */
  readonly run: (input: SimulationInput) => RunSummary | Promise<RunSummary>;
  /** Prices the architecture, when a price list is chosen. */
  readonly cost?: (draft: ProjectDraft, run: RunSummary) => CostSummary | null;
  /** Objectives to evaluate before and after. */
  readonly objectives?: SloSpec;
}

export type Verdict = "better" | "worse" | "same" | "unknown";

export const COMPARED_METRICS = [
  "success-ratio",
  "error-ratio",
  "latency-mean-ms",
  "latency-p95-ms",
  "latency-p99-ms",
  "max-utilization",
  "cost-period",
  "cost-per-million-requests",
] as const;
export type ComparedMetric = (typeof COMPARED_METRICS)[number];

/** Which way is better for each metric. */
const BETTER: Readonly<Record<ComparedMetric, "higher" | "lower">> = {
  "success-ratio": "higher",
  "error-ratio": "lower",
  "latency-mean-ms": "lower",
  "latency-p95-ms": "lower",
  "latency-p99-ms": "lower",
  "max-utilization": "lower",
  "cost-period": "lower",
  "cost-per-million-requests": "lower",
};

/** A change smaller than this share of the value before counts as no change. */
export const SAME_TOLERANCE = 0.01;

export interface Comparison {
  readonly metric: ComparedMetric;
  readonly before: number | null;
  readonly after: number | null;
  /** (after − before) / before, or null when either is unknown or the base is zero. */
  readonly relativeChange: number | null;
  readonly verdict: Verdict;
}

export interface ExperimentSide {
  readonly draft: ProjectDraft;
  readonly summary: RunSummary;
  readonly cost: CostSummary | null;
  readonly objectives: SloEvaluation | null;
}

export interface BeforeAfterResult {
  /** The seed both runs used. */
  readonly seed: number;
  readonly patch: GraphPatch;
  readonly before: ExperimentSide;
  readonly after: ExperimentSide;
  readonly comparisons: readonly Comparison[];
}

function valuesOf(
  summary: RunSummary,
  cost: CostSummary | null,
): Record<ComparedMetric, number | null> {
  const success =
    summary.arrivedRequests === 0 ? null : summary.successfulRequests / summary.arrivedRequests;
  return {
    "success-ratio": success,
    "error-ratio": success === null ? null : 1 - success,
    "latency-mean-ms": summary.meanLatencyMs,
    "latency-p95-ms": summary.p95LatencyMs,
    "latency-p99-ms": summary.p99LatencyMs,
    "max-utilization": summary.maxUtilization,
    "cost-period": cost?.period ?? null,
    "cost-per-million-requests": cost?.perMillionSuccessfulRequests ?? null,
  };
}

function compare(metric: ComparedMetric, before: number | null, after: number | null): Comparison {
  if (before === null || after === null) {
    return { metric, before, after, relativeChange: null, verdict: "unknown" };
  }
  const relativeChange =
    before === 0 ? (after === 0 ? 0 : null) : (after - before) / Math.abs(before);
  const small =
    relativeChange !== null
      ? Math.abs(relativeChange) <= SAME_TOLERANCE
      : Math.abs(after - before) <= Number.EPSILON;
  const verdict: Verdict = small
    ? "same"
    : (BETTER[metric] === "higher") === after > before
      ? "better"
      : "worse";
  return { metric, before, after, relativeChange, verdict };
}

/** The measurements an objective can be evaluated against. */
export function measurementsOf(summary: RunSummary, cost: CostSummary | null): SloMeasurements {
  const values = valuesOf(summary, cost);
  const entries: [string, number | null | undefined][] = [
    ["latency-mean-ms", values["latency-mean-ms"]],
    ["latency-p50-ms", undefined],
    ["latency-p95-ms", values["latency-p95-ms"]],
    ["latency-p99-ms", values["latency-p99-ms"]],
    ["error-ratio", values["error-ratio"]],
    ["availability", values["success-ratio"]],
    ["max-utilization", values["max-utilization"]],
    ["cost-per-million-requests", values["cost-per-million-requests"]],
  ];
  return Object.fromEntries(
    entries.filter((entry): entry is [string, number] => typeof entry[1] === "number"),
  );
}

async function side(
  draft: ProjectDraft,
  dependencies: ExperimentDependencies,
): Promise<ExperimentSide> {
  const summary = await dependencies.run(mapGraphToSimulationInput(draft));
  const cost = dependencies.cost?.(draft, summary) ?? null;
  return {
    draft,
    summary,
    cost,
    objectives:
      dependencies.objectives === undefined
        ? null
        : evaluateSlo(dependencies.objectives, measurementsOf(summary, cost)),
  };
}

/**
 * Runs the architecture as it is and as it would be with the patch, with the same seed and the
 * same workload (the patch changes the architecture, never the load), and compares what the two
 * runs measured. The runs are as reproducible as the engine is: the same project and the same
 * patch always give the same comparison.
 *
 * @throws ValidationError when the patch does not fit the project.
 * @throws ExecutionError when the patch would change the workload or the seed.
 */
export async function runBeforeAfterExperiment(
  draft: ProjectDraft,
  patch: GraphPatch,
  dependencies: ExperimentDependencies,
): Promise<BeforeAfterResult> {
  const patched = createApplyGraphPatchCommand(patch).apply(draft);
  if (
    patched.seed !== draft.seed ||
    JSON.stringify(patched.workload) !== JSON.stringify(draft.workload)
  ) {
    throw new ExecutionError(
      "EXPERIMENT_CHANGES_THE_LOAD",
      "An experiment compares architectures under the same seed and the same workload.",
    );
  }
  const before = await side(draft, dependencies);
  const after = await side(patched, dependencies);
  const first = valuesOf(before.summary, before.cost);
  const second = valuesOf(after.summary, after.cost);
  return {
    seed: draft.seed,
    patch,
    before,
    after,
    comparisons: COMPARED_METRICS.map((metric) => compare(metric, first[metric], second[metric])),
  };
}
