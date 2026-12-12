import { analyzeArchitecture } from "@scalelab/analytical-engine";
import {
  mapGraphToSimulationInput,
  type CostSettings,
  type CostSummary,
  type ProjectDraft,
  type RunSummary,
} from "@scalelab/application";
import { calculateRequestEfficiency, requestsOfPeriod } from "@scalelab/cost-estimator";
import { averageLoadFraction } from "@scalelab/domain";
import { componentRegistry } from "../component-registry";
import { deriveFootprints } from "../cost/cost-footprint";
import { estimateCosts } from "../cost/estimate-cost";
import { resolveCostSettings } from "../cost/resolve-cost-settings";

/**
 * What the architecture of a project costs for the period of the settings, and what each million
 * of the requests it answered costs. Null when the catalog of the settings is not one ScaleLab has.
 * Prices that a catalog does not have are left out of the total, as in the Cost tab.
 */
export function priceRun(
  draft: ProjectDraft,
  run: RunSummary,
  settings: CostSettings,
): CostSummary | null {
  const { catalog, region, assumptions } = resolveCostSettings(settings);
  if (catalog === undefined) {
    return null;
  }
  const input = mapGraphToSimulationInput(draft);
  const footprints = deriveFootprints(
    input,
    analyzeArchitecture(input),
    (componentType) => componentRegistry.get(componentType as never)?.costModel?.models ?? [],
    assumptions,
  );
  const estimate = estimateCosts(footprints, catalog, region, assumptions.hours);
  const seconds = (draft.workload?.durationMs ?? 0) / 1000;
  const load = averageLoadFraction(assumptions);
  const requests =
    seconds === 0
      ? { arrivedRequests: 0, successfulRequests: 0 }
      : requestsOfPeriod(
          (run.arrivedRequests / seconds) * load,
          (run.successfulRequests / seconds) * load,
          assumptions.hours,
        );
  return {
    period: estimate.total,
    currency: estimate.currency,
    perMillionSuccessfulRequests: calculateRequestEfficiency({
      totalCost: estimate.total,
      ...requests,
    }).costPerMillionSuccessfulRequests,
  };
}
