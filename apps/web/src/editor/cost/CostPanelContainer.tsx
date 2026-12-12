import { mapGraphToSimulationInput, validateProjectDraft } from "@scalelab/application";
import { BUILT_IN_CATALOGS, DEFAULT_CATALOG_ID, catalogRegions } from "@scalelab/cost-estimator";
import { useCallback, useMemo, useState } from "react";
import { componentRegistry } from "../component-registry";
import { readLatestResult, selectPreview, usePreviewStore } from "../preview/preview-store";
import { selectDraft, useDocumentStore } from "../state/document-store";
import { CostPanel } from "./CostPanel";
import { DEFAULT_ASSUMPTIONS, deriveFootprints } from "./cost-footprint";
import { defaultRegion, estimateCosts } from "./estimate-cost";

export function CostPanelContainer() {
  const draft = useDocumentStore(selectDraft);
  const analysis = readLatestResult(usePreviewStore(selectPreview));
  const [catalogId, setCatalogId] = useState(DEFAULT_CATALOG_ID);
  const [chosenRegion, setChosenRegion] = useState<string | null>(null);

  const catalog = BUILT_IN_CATALOGS.find((entry) => entry.id === catalogId) ?? BUILT_IN_CATALOGS[0];
  const regions = useMemo(() => (catalog === undefined ? [] : catalogRegions(catalog)), [catalog]);
  const region =
    chosenRegion !== null && regions.includes(chosenRegion)
      ? chosenRegion
      : catalog === undefined
        ? ""
        : defaultRegion(catalog);

  const canPrice = validateProjectDraft(draft, componentRegistry).length === 0;
  const estimate = useMemo(() => {
    if (!canPrice || catalog === undefined) {
      return null;
    }
    const footprints = deriveFootprints(
      mapGraphToSimulationInput(draft),
      analysis,
      (componentType) => componentRegistry.get(componentType as never)?.costModel?.models ?? [],
    );
    return estimateCosts(footprints, catalog, region, DEFAULT_ASSUMPTIONS.hours);
  }, [canPrice, catalog, draft, analysis, region]);

  const nameOfComponent = useCallback(
    (componentId: string) =>
      draft.architecture.nodes.find((node) => node.id === componentId)?.name ?? componentId,
    [draft],
  );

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
        setCatalogId(id);
        setChosenRegion(null);
      }}
      onRegion={setChosenRegion}
      assumptions={DEFAULT_ASSUMPTIONS}
      ratePerSecond={analysis?.operatingRatePerSecond ?? 0}
      nameOfComponent={nameOfComponent}
    />
  );
}
