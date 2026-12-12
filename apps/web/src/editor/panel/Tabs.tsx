import { useId, type KeyboardEvent, type ReactNode } from "react";

export interface TabDefinition {
  readonly id: string;
  readonly label: string;
}

interface TabsProps {
  readonly tabs: readonly TabDefinition[];
  readonly selectedTabId: string;
  readonly onSelectTab: (tabId: string) => void;
  readonly label: string;
  readonly children: ReactNode;
}

/** Accessible tabs: arrow keys move between tabs, Home and End jump to the first and last. */
export function Tabs({ tabs, selectedTabId, onSelectTab, label, children }: TabsProps) {
  const baseId = useId();

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = tabs.findIndex((tab) => tab.id === selectedTabId);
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
      onSelectTab(target.id);
      document.getElementById(`${baseId}-tab-${target.id}`)?.focus();
    }
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={handleKeyDown}
        className="sticky top-0 z-10 flex gap-1 overflow-x-auto border-b border-border bg-surface-sunken px-4"
      >
        {tabs.map((tab) => {
          const isSelected = tab.id === selectedTabId;
          return (
            <button
              key={tab.id}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => {
                onSelectTab(tab.id);
              }}
              className="border-b-2 border-transparent px-3 py-2 text-sm text-content-muted aria-selected:border-accent aria-selected:font-semibold aria-selected:text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${selectedTabId}`}
      >
        {children}
      </div>
    </div>
  );
}
