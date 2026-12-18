import { createAddNodeCommand } from "@scalelab/application";
import { useMemo, useState } from "react";
import { calculateDefaultNodePosition } from "../canvas/default-node-position";
import { componentRegistry } from "../component-registry";
import { selectExecute, useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { useI18n } from "../../i18n";
import { ComponentPalette } from "./ComponentPalette";
import { filterPaletteItems } from "./filter-palette-items";
import type { PaletteCategoryFilter, PaletteItem } from "./palette.types";

export function ComponentPaletteContainer() {
  const { tOr } = useI18n();
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<PaletteCategoryFilter>(null);
  const execute = useDocumentStore(selectExecute);
  const isCollapsed = useUiStore((state) => state.isPaletteCollapsed);
  const togglePalette = useUiStore((state) => state.togglePalette);
  // Items carry translated text, so searching works in the language being displayed.
  const items = useMemo<readonly PaletteItem[]>(
    () =>
      componentRegistry.list().map((definition) => ({
        type: definition.type,
        displayName: tOr(`component.${definition.type}.name`, definition.displayName),
        description: tOr(`component.${definition.type}.description`, definition.description),
        category: definition.category,
        isSimulatable: definition.isSimulatable,
        engines: [
          ...((definition.simulationModel?.analytical.length ?? 0) > 0
            ? (["analytical"] as const)
            : []),
          ...((definition.simulationModel?.discreteEvent.length ?? 0) > 0
            ? (["discrete-event"] as const)
            : []),
        ],
      })),
    [tOr],
  );
  const visibleItems = useMemo(
    () => filterPaletteItems(items, searchQuery, categoryFilter),
    [items, searchQuery, categoryFilter],
  );

  return (
    <ComponentPalette
      items={visibleItems}
      searchQuery={searchQuery}
      categoryFilter={categoryFilter}
      onSearchQueryChange={setSearchQuery}
      onCategoryFilterChange={setCategoryFilter}
      isCollapsed={isCollapsed}
      onToggleCollapsed={togglePalette}
      onAddComponent={(componentType) => {
        const definition = componentRegistry
          .list()
          .find((candidate) => candidate.type === componentType);
        if (definition === undefined) {
          return;
        }
        const existingNodeCount = useDocumentStore.getState().draft.architecture.nodes.length;
        execute(
          createAddNodeCommand({
            definition,
            position: calculateDefaultNodePosition(existingNodeCount),
            baseName: tOr(`component.${definition.type}.name`, definition.displayName),
          }),
        );
      }}
    />
  );
}
