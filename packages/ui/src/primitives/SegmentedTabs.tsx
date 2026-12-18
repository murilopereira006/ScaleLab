import type { KeyboardEvent } from "react";
import type { PixelIconName } from "../icons/pixel-icons";
import { PixelIcon } from "./PixelIcon";
import styles from "./SegmentedTabs.module.css";

export interface SegmentedTab<TId extends string> {
  readonly id: TId;
  readonly label: string;
  readonly icon?: PixelIconName;
}

interface SegmentedTabsProps<TId extends string> {
  readonly tabs: readonly SegmentedTab<TId>[];
  readonly selectedId: TId;
  readonly onSelect: (id: TId) => void;
  /** Names the group for assistive technology. */
  readonly label: string;
  /** Id prefix of the tabs; each tab is `${idPrefix}-${id}`. */
  readonly idPrefix: string;
  /** Id of the region the tabs control. */
  readonly controlsId: string;
  readonly className?: string;
}

/**
 * A row of tabs drawn as a segmented control on the shell. Arrow keys move between the tabs,
 * Home and End jump to the first and the last, as tabs do.
 */
export function SegmentedTabs<TId extends string>({
  tabs,
  selectedId,
  onSelect,
  label,
  idPrefix,
  controlsId,
  className,
}: SegmentedTabsProps<TId>) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = tabs.findIndex((tab) => tab.id === selectedId);
    const lastIndex = tabs.length - 1;
    const targetIndex = {
      ArrowRight: currentIndex === lastIndex ? 0 : currentIndex + 1,
      ArrowLeft: currentIndex === 0 ? lastIndex : currentIndex - 1,
      Home: 0,
      End: lastIndex,
    }[event.key];
    const target = targetIndex === undefined ? undefined : tabs[targetIndex];
    if (target !== undefined) {
      event.preventDefault();
      onSelect(target.id);
      document.getElementById(`${idPrefix}-${target.id}`)?.focus();
    }
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={[styles["list"], className].filter(Boolean).join(" ")}
    >
      {tabs.map((tab) => {
        const isSelected = tab.id === selectedId;
        return (
          <button
            key={tab.id}
            id={`${idPrefix}-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-controls={controlsId}
            tabIndex={isSelected ? 0 : -1}
            className={styles["tab"]}
            onClick={() => {
              onSelect(tab.id);
            }}
          >
            {tab.icon === undefined ? null : <PixelIcon name={tab.icon} size={12} />}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
