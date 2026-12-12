import { mapGraphToSimulationInput, validateProjectDraft } from "@scalelab/application";
import { BUILT_IN_CATALOGS, catalogRegions } from "@scalelab/cost-estimator";
import {
  DEFAULT_COST_ASSUMPTIONS,
  costSettingsSchema,
  type CostAssumptions,
} from "@scalelab/domain";
import { createSetCostSettingsCommand } from "@scalelab/application";
import { useCallback, useMemo } from "react";
import { componentRegistry } from "../component-registry";
import { readLatestResult, selectPreview, usePreviewStore } from "../preview/preview-store";
import { selectDraft, selectExecute, useDocumentStore } from "../state/document-store";
import { CostPanel } from "./CostPanel";
import { deriveFootprints } from "./cost-footprint";
import { estimateCosts } from "./estimate-cost";
import { resolveCostSettings } from "./resolve-cost-settings";

export function CostPanelContainer() {
  const draft = useDocumentStore(selectDraft);
  const execute = useDocumentStore(selectExecute);
  const analysis = readLatestResult(usePreviewStore(selectPreview));
  const { catalog, catalogId, region, assumptions } = useMemo(
    () => resolveCostSettings(draft.costSettings),
    [draft.costSettings],
  );
  const regions = useMemo(() => (catalog === undefined ? [] : catalogRegions(catalog)), [catalog]);

  const canPrice = validateProjectDraft(draft, componentRegistry).length === 0;
  const estimate = useMemo(() => {
    if (!canPrice || catalog === undefined) {
      return null;
    }
    const footprints = deriveFootprints(
      mapGraphToSimulationInput(draft),
      analysis,
      (componentType) => componentRegistry.get(componentType as never)?.costModel?.models ?? [],
      assumptions,
    );
    return estimateCosts(footprints, catalog, region, assumptions.hours);
  }, [canPrice, catalog, draft, analysis, region, assumptions]);

  const nameOfComponent = useCallback(
    (componentId: string) =>
      draft.architecture.nodes.find((node) => node.id === componentId)?.name ?? componentId,
    [draft],
  );

  /** Keeps the settings of the project, as long as they are valid as a whole. */
  const keep = (next: {
    catalogId: string;
    region: string | null;
    assumptions: CostAssumptions;
  }) => {
    const parsed = costSettingsSchema.safeParse(next);
    if (parsed.success) {
      execute(createSetCostSettingsCommand(parsed.data));
    }
  };

  if (catalog === undefined) {
    return null;
  }
  return (
    <CostPanel
      estimate={estimate}
      catalogs={BUILT_IN_CATALOGS}
      catalog={catalog}
      regions={regions}
      region={region}
      onCatalog={(id) => {
        keep({ catalogId: id, region: null, assumptions });
      }}
      onRegion={(chosen) => {
        keep({ catalogId, region: chosen, assumptions });
      }}
      assumptions={assumptions}
      onAssumptions={(next) => {
        keep({ catalogId, region, assumptions: next });
      }}
      onResetAssumptions={() => {
        keep({ catalogId, region, assumptions: DEFAULT_COST_ASSUMPTIONS });
      }}
      isCustomized={JSON.stringify(assumptions) !== JSON.stringify(DEFAULT_COST_ASSUMPTIONS)}
      ratePerSecond={analysis?.operatingRatePerSecond ?? 0}
      nameOfComponent={nameOfComponent}
    />
  );
}
