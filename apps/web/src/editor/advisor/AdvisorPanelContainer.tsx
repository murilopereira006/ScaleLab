import { diagnose, recommend, type Recommendation } from "@scalelab/advisor";
import {
  createApplyGraphPatchCommand,
  createSetSlosCommand,
  mapGraphToSimulationInput,
  runBeforeAfterExperiment,
  validateProjectDraft,
  type CostSummary,
  type ProjectDraft,
  type RunSummary,
} from "@scalelab/application";
import { calculateRequestEfficiency, requestsOfPeriod } from "@scalelab/cost-estimator";
import { averageLoadFraction, type SloSpec } from "@scalelab/domain";
import { useCallback, useMemo, useRef, useState } from "react";
import { createRunClient, type RunClient } from "../../simulation/run/run-client";
import { componentRegistry } from "../component-registry";
import { deriveFootprints } from "../cost/cost-footprint";
import { estimateCosts } from "../cost/estimate-cost";
import { resolveCostSettings } from "../cost/resolve-cost-settings";
import { readLatestResult, selectPreview, usePreviewStore } from "../preview/preview-store";
import { selectDraft, selectExecute, useDocumentStore } from "../state/document-store";
import { AdvisorPanel, type ExperimentState } from "./AdvisorPanel";
import { buildDiagnosisContext } from "./advisor-context";

const OBJECTIVES_ID = "advisor-objectives";
const DEFAULT_OBJECTIVES = { p95Ms: 500, availabilityPercent: 99 };

/** The objectives of the comparison: a latency and an availability, both of which have to hold. */
function objectivesSpec(value: { p95Ms: number; availabilityPercent: number }): SloSpec {
  return {
    kind: "all",
    id: OBJECTIVES_ID,
    name: "Advisor objectives",
    parts: [
      { kind: "objective", id: "p95", name: "p95", metric: "latency-p95-ms", target: value.p95Ms },
      {
        kind: "objective",
        id: "availability",
        name: "availability",
        metric: "availability",
        target: value.availabilityPercent / 100,
      },
    ],
  };
}

/** The objectives the project keeps, or the defaults when it keeps none of the advisor's. */
export function objectivesOf(slos: readonly SloSpec[]): {
  p95Ms: number;
  availabilityPercent: number;
} {
  const kept = slos.find((spec) => spec.id === OBJECTIVES_ID);
  if (kept?.kind !== "all") {
    return DEFAULT_OBJECTIVES;
  }
  let { p95Ms, availabilityPercent } = DEFAULT_OBJECTIVES;
  for (const part of kept.parts) {
    if (part.kind === "objective" && part.metric === "latency-p95-ms") {
      p95Ms = part.target;
    } else if (part.kind === "objective" && part.metric === "availability") {
      availabilityPercent = Math.round(part.target * 100 * 1e6) / 1e6;
    }
  }
  return { p95Ms, availabilityPercent };
}

export function AdvisorPanelContainer() {
  const draft = useDocumentStore(selectDraft);
  const execute = useDocumentStore(selectExecute);
  const analysis = readLatestResult(usePreviewStore(selectPreview));
  const [experiments, setExperiments] = useState<Record<string, ExperimentState | undefined>>({});
  const [applied, setApplied] = useState<string | null>(null);
  const objectives = useMemo(() => objectivesOf(draft.slos), [draft.slos]);
  const client = useRef<RunClient | null>(null);

  const canAnalyze = validateProjectDraft(draft, componentRegistry).length === 0;
  const settings = useMemo(() => resolveCostSettings(draft.costSettings), [draft.costSettings]);
  const { catalog, region, assumptions } = settings;

  const recommendations = useMemo<readonly Recommendation[] | null>(() => {
    if (!canAnalyze || analysis === null) {
      return null;
    }
    const input = mapGraphToSimulationInput(draft);
    const modelsOf = (componentType: string) =>
      componentRegistry.get(componentType as never)?.costModel?.models ?? [];
    const estimate =
      catalog === undefined
        ? null
        : estimateCosts(
            deriveFootprints(input, analysis, modelsOf, assumptions),
            catalog,
            region,
            assumptions.hours,
          );
    const context = buildDiagnosisContext(draft, input, analysis, estimate);
    return recommend(draft, diagnose(context), {
      defaultConfigOf: (componentType) =>
        componentRegistry.get(componentType as never)?.defaultConfig,
    });
  }, [analysis, canAnalyze, assumptions, catalog, draft, region]);

  const nameOfNode = useCallback(
    (nodeId: string) => draft.architecture.nodes.find((node) => node.id === nodeId)?.name ?? nodeId,
    [draft],
  );

  const costOf = useCallback(
    (project: ProjectDraft, run: RunSummary): CostSummary | null => {
      if (catalog === undefined || analysis === null) {
        return null;
      }
      const footprints = deriveFootprints(
        mapGraphToSimulationInput(project),
        analysis,
        (componentType) => componentRegistry.get(componentType as never)?.costModel?.models ?? [],
        assumptions,
      );
      const estimate = estimateCosts(footprints, catalog, region, assumptions.hours);
      const load = averageLoadFraction(assumptions);
      const seconds = (project.workload?.durationMs ?? 0) / 1000;
      const requests =
        seconds === 0
          ? { arrivedRequests: 0, successfulRequests: 0 }
          : requestsOfPeriod(
              (run.arrivedRequests / seconds) * load,
              (run.successfulRequests / seconds) * load,
              assumptions.hours,
            );
      const efficiency = calculateRequestEfficiency({ totalCost: estimate.total, ...requests });
      return {
        period: estimate.total,
        currency: estimate.currency,
        perMillionSuccessfulRequests: efficiency.costPerMillionSuccessfulRequests,
      };
    },
    [analysis, assumptions, catalog, region],
  );

  const compare = (recommendation: Recommendation) => {
    client.current ??= createRunClient();
    const runs = client.current;
    setExperiments((current) => ({ ...current, [recommendation.id]: { status: "running" } }));
    void runBeforeAfterExperiment(draft, recommendation.patch, {
      run: (input) => runs.run(input),
      cost: costOf,
      objectives: objectivesSpec(objectives),
    })
      .then((result) => {
        setExperiments((current) => ({
          ...current,
          [recommendation.id]: {
            status: "done",
            result,
            currency: result.before.cost?.currency ?? null,
          },
        }));
      })
      .catch((error: unknown) => {
        setExperiments((current) => ({
          ...current,
          [recommendation.id]: {
            status: "failed",
            message: error instanceof Error ? error.message : String(error),
          },
        }));
      });
  };

  return (
    <AdvisorPanel
      recommendations={recommendations}
      nameOfNode={nameOfNode}
      experiments={experiments}
      onCompare={compare}
      onApply={(recommendation) => {
        execute(createApplyGraphPatchCommand(recommendation.patch));
        setApplied(recommendation.patch.label);
        setExperiments({});
      }}
      applied={applied}
      objectives={objectives}
      onObjectives={(value) => {
        execute(createSetSlosCommand([objectivesSpec(value)]));
      }}
    />
  );
}
