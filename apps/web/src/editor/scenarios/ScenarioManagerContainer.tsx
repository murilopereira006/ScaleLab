import {
  createRemoveScenarioCommand,
  createSaveScenarioCommand,
  draftOfSnapshot,
  mapGraphToSimulationInput,
  snapshotOfDraft,
  type ProjectDraft,
} from "@scalelab/application";
import { averageLoadFraction, type SavedScenario } from "@scalelab/domain";
import { calculateRequestEfficiency, requestsOfPeriod } from "@scalelab/cost-estimator";
import { useRef, useState } from "react";
import { useI18n } from "../../i18n";
import { analyzeArchitecture } from "@scalelab/analytical-engine";
import { createRunClient, type RunClient } from "../../simulation/run/run-client";
import { componentRegistry } from "../component-registry";
import { deriveFootprints } from "../cost/cost-footprint";
import { estimateCosts } from "../cost/estimate-cost";
import { resolveCostSettings, type ResolvedCostSettings } from "../cost/resolve-cost-settings";
import {
  selectDraft,
  selectExecute,
  selectReplaceDraft,
  useDocumentStore,
} from "../state/document-store";
import { ScenarioManager, type ScenarioColumn, type ScenarioComparison } from "./ScenarioManager";
import { metricsOfRun } from "./scenario-metrics";
import { MAX_SCENARIOS, uniqueScenarioName } from "./scenario-names";

let counter = 0;

/** A scenario of the project: a copy of what is edited, under a name. */
function newScenario(name: string, draft: ProjectDraft): SavedScenario {
  counter += 1;
  return {
    id: `scenario-${String(Date.now())}-${String(counter)}`,
    name,
    project: snapshotOfDraft(draft),
  };
}

/** The highest rate of the workload, to say how big a load a scenario is run with. */
export function peakRatePerSecond(draft: ProjectDraft): number {
  const profile = draft.workload?.profile;
  switch (profile?.kind) {
    case "constant":
      return profile.requestsPerSecond;
    case "ramp":
      return Math.max(profile.startRequestsPerSecond, profile.endRequestsPerSecond);
    case "spike":
      return Math.max(profile.baseRequestsPerSecond, profile.peakRequestsPerSecond);
    case "burst":
      return Math.max(profile.baseRequestsPerSecond, profile.burstRequestsPerSecond);
    case undefined:
      return 0;
  }
}

async function columnOf(
  id: string,
  name: string,
  draft: ProjectDraft,
  runs: RunClient,
  settings: ResolvedCostSettings,
): Promise<{ column: ScenarioColumn; currency: string | null }> {
  const input = mapGraphToSimulationInput(draft);
  const summary = await runs.run(input);
  const { catalog, region, assumptions } = settings;
  let cost = null;
  if (catalog !== undefined) {
    const footprints = deriveFootprints(
      input,
      analyzeArchitecture(input),
      (componentType) => componentRegistry.get(componentType as never)?.costModel?.models ?? [],
      assumptions,
    );
    const estimate = estimateCosts(footprints, catalog, region, assumptions.hours);
    const load = averageLoadFraction(assumptions);
    const seconds = (draft.workload?.durationMs ?? 0) / 1000;
    const requests =
      seconds === 0
        ? { arrivedRequests: 0, successfulRequests: 0 }
        : requestsOfPeriod(
            (summary.arrivedRequests / seconds) * load,
            (summary.successfulRequests / seconds) * load,
            assumptions.hours,
          );
    cost = {
      period: estimate.total,
      currency: estimate.currency,
      perMillionSuccessfulRequests: calculateRequestEfficiency({
        totalCost: estimate.total,
        ...requests,
      }).costPerMillionSuccessfulRequests,
    };
  }
  return {
    column: {
      id,
      name,
      seed: draft.seed,
      peakRatePerSecond: peakRatePerSecond(draft),
      metrics: metricsOfRun(summary, cost),
    },
    currency: cost?.currency ?? null,
  };
}

export function ScenarioManagerContainer() {
  const { t } = useI18n();
  const draft = useDocumentStore(selectDraft);
  const replaceDraft = useDocumentStore(selectReplaceDraft);
  const execute = useDocumentStore(selectExecute);
  const scenarios = draft.scenarios;
  const costSettings = resolveCostSettings(draft.costSettings);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [comparison, setComparison] = useState<ScenarioComparison | null>(null);
  const client = useRef<RunClient | null>(null);

  const compare = () => {
    client.current ??= createRunClient();
    const runs = client.current;
    setComparison({ status: "running" });
    const chosen = scenarios.filter((scenario) => selected.has(scenario.id));
    void (async () => {
      const entries = [
        { id: "current", name: t("scenarios.current"), draft },
        ...chosen.map((scenario) => ({
          id: scenario.id,
          name: scenario.name,
          draft: draftOfSnapshot(scenario.project, draft),
        })),
      ];
      const columns: ScenarioColumn[] = [];
      let currency: string | null = null;
      for (const entry of entries) {
        const done = await columnOf(entry.id, entry.name, entry.draft, runs, costSettings);
        columns.push(done.column);
        currency = done.currency ?? currency;
      }
      setComparison({ status: "done", columns, currency });
    })().catch((error: unknown) => {
      setComparison({
        status: "failed",
        message: error instanceof Error ? error.message : String(error),
      });
    });
  };

  const open = (scenario: SavedScenario) => {
    const current = JSON.stringify(snapshotOfDraft(draft));
    const kept = scenarios.some((entry) => JSON.stringify(entry.project) === current);
    // The copy of what is being left goes into the project that is opened, so it is not lost.
    const withCopy = kept
      ? draft
      : createSaveScenarioCommand(
          newScenario(
            uniqueScenarioName(t("scenarios.beforeOpening", { name: scenario.name }), scenarios),
            draft,
          ),
        ).apply(draft);
    replaceDraft(draftOfSnapshot(scenario.project, withCopy));
    setComparison(null);
  };

  return (
    <ScenarioManager
      scenarios={scenarios.map((scenario) => ({
        id: scenario.id,
        name: scenario.name,
        nodeCount: scenario.project.architecture.nodes.length,
        seed: scenario.project.seed,
        peakRatePerSecond: peakRatePerSecond(draftOfSnapshot(scenario.project, draft)),
      }))}
      maxScenarios={MAX_SCENARIOS}
      defaultName={uniqueScenarioName(draft.name, scenarios)}
      selected={selected}
      onToggle={(id) => {
        setSelected((current) => {
          const next = new Set(current);
          if (!next.delete(id)) {
            next.add(id);
          }
          return next;
        });
      }}
      onClone={(name) => {
        execute(createSaveScenarioCommand(newScenario(uniqueScenarioName(name, scenarios), draft)));
      }}
      onOpen={(id) => {
        const scenario = scenarios.find((entry) => entry.id === id);
        if (scenario !== undefined) {
          open(scenario);
        }
      }}
      onDelete={(id) => {
        execute(createRemoveScenarioCommand(id));
        setSelected((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }}
      onCompare={compare}
      comparison={comparison}
    />
  );
}
