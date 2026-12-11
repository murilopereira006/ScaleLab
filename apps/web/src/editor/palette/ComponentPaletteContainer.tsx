import { useMemo, useState } from "react";
import { componentRegistry } from "../component-registry";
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
    />
  );
}
