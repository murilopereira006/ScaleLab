import { COMPONENT_CATEGORIES, type ComponentCategory } from "@scalelab/application";
import { Button, PixelIcon } from "@scalelab/ui";
import { useId } from "react";
import { componentIconName } from "../nodes/component-icon";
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
  /** Folded to a rail of icons. */
  readonly isCollapsed?: boolean;
  readonly onToggleCollapsed?: () => void;
}

const ALL_CATEGORIES_VALUE = "all";

function isComponentCategory(value: string): value is ComponentCategory {
  return COMPONENT_CATEGORIES.some((category) => category === value);
}

const fieldClassName =
  "w-full rounded-[2px] border border-border bg-surface px-2 py-1.5 text-content placeholder:text-content-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

interface CollapsedPaletteProps {
  readonly items: readonly PaletteItem[];
  readonly onAddComponent: (componentType: string) => void;
  readonly onExpand: () => void;
}

/** The palette folded to a rail of icons: each still adds its component, and can be dragged. */
function CollapsedPalette({ items, onAddComponent, onExpand }: CollapsedPaletteProps) {
  const { t } = useI18n();

  return (
    <div className="flex flex-col items-center gap-1 py-2">
      <Button variant="ghost" size="sm" icon="chevron-right" iconOnly onClick={onExpand}>
        {t("palette.expand")}
      </Button>
      <ul aria-label={t("palette.listLabel")} className="flex flex-col gap-1">
        {items.map((item) => (
          <li
            key={item.type}
            data-component-type={item.type}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData(COMPONENT_DRAG_MEDIA_TYPE, item.type);
              event.dataTransfer.effectAllowed = "copy";
            }}
          >
            <Button
              variant="ghost"
              icon={componentIconName(item.type)}
              iconOnly
              title={item.displayName}
              onClick={() => {
                onAddComponent(item.type);
              }}
            >
              {t("palette.addLabel", { name: item.displayName })}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ComponentPalette({
  items,
  searchQuery,
  categoryFilter,
  onSearchQueryChange,
  onCategoryFilterChange,
  onAddComponent,
  isCollapsed = false,
  onToggleCollapsed,
}: ComponentPaletteProps) {
  const { t, formatList } = useI18n();
  const searchId = useId();
  const categoryId = useId();

  if (isCollapsed) {
    return (
      <CollapsedPalette
        items={items}
        onAddComponent={onAddComponent}
        onExpand={() => onToggleCollapsed?.()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 px-3 pb-4 text-sm">
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={searchId} className="sr-only">
            {t("palette.searchLabel")}
          </label>
          <input
            id={searchId}
            type="search"
            placeholder={t("palette.searchLabel")}
            value={searchQuery}
            onChange={(event) => {
              onSearchQueryChange(event.target.value);
            }}
            className={fieldClassName}
          />
        </div>
        {onToggleCollapsed === undefined ? null : (
          <Button
            variant="ghost"
            size="sm"
            icon="chevron-left"
            iconOnly
            onClick={onToggleCollapsed}
          >
            {t("palette.collapse")}
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={categoryId} className="label-mono text-content-muted">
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
        <ul aria-label={t("palette.listLabel")} className="-mx-1 flex flex-col">
          {items.map((item) => {
            const engines = item.isSimulatable
              ? t("node.simulatedBy", {
                  engines: formatList(item.engines.map((engine) => t(`engine.${engine}`))),
                })
              : t("node.notSimulatable");
            return (
              <li
                key={item.type}
                className="group flex cursor-grab items-center gap-3 rounded-[2px] px-1 py-1.5 transition-colors duration-150 ease-out hover:bg-surface-sunken active:cursor-grabbing"
                data-component-type={item.type}
                title={`${item.description}\n${engines}`}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(COMPONENT_DRAG_MEDIA_TYPE, item.type);
                  event.dataTransfer.effectAllowed = "copy";
                }}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[2px] border border-border-subtle bg-surface text-content transition-transform duration-150 ease-out group-hover:-translate-y-px">
                  <PixelIcon name={componentIconName(item.type)} size={24} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold text-content">{item.displayName}</span>
                  <span className="label-mono mt-1 text-content-muted">
                    {t(`category.${item.category}`)}
                  </span>
                  {item.isSimulatable ? null : (
                    <span className="mt-1 text-xs text-warning">{t("node.notSimulatable")}</span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  icon="plus"
                  iconOnly
                  onClick={() => {
                    onAddComponent(item.type);
                  }}
                  className="opacity-70 group-hover:opacity-100 focus-visible:opacity-100"
                >
                  {t("palette.addLabel", { name: item.displayName })}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
