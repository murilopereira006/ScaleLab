import { COMPONENT_CATEGORIES, type ComponentCategory } from "@scalelab/application";
import { useId } from "react";
import { COMPONENT_DRAG_MEDIA_TYPE } from "./palette-drag";
import { useI18n } from "../../i18n";
import type { PaletteCategoryFilter, PaletteItem } from "./palette.types";

interface ComponentPaletteProps {
  readonly items: readonly PaletteItem[];
  readonly searchQuery: string;
  readonly categoryFilter: PaletteCategoryFilter;
  readonly onSearchQueryChange: (searchQuery: string) => void;
  readonly onCategoryFilterChange: (categoryFilter: PaletteCategoryFilter) => void;
  readonly onAddComponent: (componentType: string) => void;
}

const ALL_CATEGORIES_VALUE = "all";

function isComponentCategory(value: string): value is ComponentCategory {
  return COMPONENT_CATEGORIES.some((category) => category === value);
}

const fieldClassName =
  "w-full rounded-sm border border-border bg-surface px-2 py-1 text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function ComponentPalette({
  items,
  searchQuery,
  categoryFilter,
  onSearchQueryChange,
  onCategoryFilterChange,
  onAddComponent,
}: ComponentPaletteProps) {
  const { t, formatList } = useI18n();
  const searchId = useId();
  const categoryId = useId();

  return (
    <div className="flex flex-col gap-3 px-4 pb-4 text-sm">
      <div className="flex flex-col gap-1">
        <label htmlFor={searchId} className="text-content-muted">
          {t("palette.searchLabel")}
        </label>
        <input
          id={searchId}
          type="search"
          value={searchQuery}
          onChange={(event) => {
            onSearchQueryChange(event.target.value);
          }}
          className={fieldClassName}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={categoryId} className="text-content-muted">
          {t("palette.categoryLabel")}
        </label>
        <select
          id={categoryId}
          value={categoryFilter ?? ALL_CATEGORIES_VALUE}
          onChange={(event) => {
            const { value } = event.target;
            onCategoryFilterChange(isComponentCategory(value) ? value : null);
          }}
          className={fieldClassName}
        >
          <option value={ALL_CATEGORIES_VALUE}>{t("palette.allCategories")}</option>
          {COMPONENT_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {t(`category.${category}`)}
            </option>
          ))}
        </select>
      </div>

      {items.length === 0 ? (
        <p role="status" className="text-content-muted">
          {t("palette.noMatch")}
        </p>
      ) : (
        <ul aria-label={t("palette.listLabel")} className="flex flex-col gap-2">
          {items.map((item) => (
            <li
              key={item.type}
              className="cursor-grab rounded-md border border-border bg-surface-raised p-2"
              data-component-type={item.type}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(COMPONENT_DRAG_MEDIA_TYPE, item.type);
                event.dataTransfer.effectAllowed = "copy";
              }}
            >
              <p className="font-semibold text-content">{item.displayName}</p>
              <p className="text-content-muted">
                {t(`category.${item.category}`)}
                {item.isSimulatable
                  ? ` · ${t("node.simulatedBy", { engines: formatList(item.engines.map((engine) => t(`engine.${engine}`))) })}`
                  : ` · ${t("node.notSimulatable")}`}
              </p>
              <p className="text-content-muted">{item.description}</p>
              <button
                type="button"
                onClick={() => {
                  onAddComponent(item.type);
                }}
                aria-label={t("palette.addLabel", { name: item.displayName })}
                className="mt-2 rounded-sm border border-border bg-surface px-2 py-1 text-content hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                {t("palette.add")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
