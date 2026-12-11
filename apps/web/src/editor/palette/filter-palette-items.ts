import type { PaletteCategoryFilter, PaletteItem } from "./palette.types";

function normalize(text: string): string {
  return text.trim().toLocaleLowerCase();
}

/** Matches the query against the name, description and type, ignoring case and extra spaces. */
export function filterPaletteItems(
  items: readonly PaletteItem[],
  searchQuery: string,
  categoryFilter: PaletteCategoryFilter,
): readonly PaletteItem[] {
  const normalizedQuery = normalize(searchQuery);

  return items.filter((item) => {
    const isInCategory = categoryFilter === null || item.category === categoryFilter;
    const isMatch =
      normalizedQuery === "" ||
      [item.displayName, item.description, item.type].some((field) =>
        normalize(field).includes(normalizedQuery),
      );
    return isInCategory && isMatch;
  });
}
