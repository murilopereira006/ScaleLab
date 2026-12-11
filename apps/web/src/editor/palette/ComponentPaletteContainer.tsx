import { createAddNodeCommand } from "@scalelab/application";
import { useMemo, useState } from "react";
import { calculateDefaultNodePosition } from "../canvas/default-node-position";
import { componentRegistry } from "../component-registry";
import { selectExecute, useDocumentStore } from "../state/document-store";
import { ComponentPalette } from "./ComponentPalette";
import { filterPaletteItems } from "./filter-palette-items";
import type { PaletteCategoryFilter, PaletteItem } from "./palette.types";

const ALL_ITEMS: readonly PaletteItem[] = componentRegistry.list().map((definition) => ({
  type: definition.type,
  displayName: definition.displayName,
  description: definition.description,
  category: definition.category,
  isSimulatable: definition.isSimulatable,
}));

export function ComponentPaletteContainer() {
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<PaletteCategoryFilter>(null);
  const execute = useDocumentStore(selectExecute);
  const visibleItems = useMemo(
    () => filterPaletteItems(ALL_ITEMS, searchQuery, categoryFilter),
    [searchQuery, categoryFilter],
  );

  return (
    <ComponentPalette
      items={visibleItems}
      searchQuery={searchQuery}
      categoryFilter={categoryFilter}
      onSearchQueryChange={setSearchQuery}
      onCategoryFilterChange={setCategoryFilter}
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
          }),
        );
      }}
    />
  );
}
