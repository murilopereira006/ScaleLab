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
  /** Only the row of tabs shows; the content is not rendered. */
  readonly isCollapsed?: boolean;
  /** Controls placed at the end of the row, such as the button that collapses it. */
  readonly trailing?: ReactNode;
}

/** Accessible tabs: arrow keys move between tabs, Home and End jump to the first and last. */
export function Tabs({
  tabs,
  selectedTabId,
  onSelectTab,
  label,
  children,
  isCollapsed = false,
  trailing,
}: TabsProps) {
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
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border-subtle bg-surface-raised pr-2">
        <div
          role="tablist"
          aria-label={label}
          onKeyDown={handleKeyDown}
          className="flex flex-1 gap-1 overflow-x-auto px-2"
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
                className="relative px-3 py-2.5 text-sm whitespace-nowrap text-content-muted transition-colors duration-150 ease-out after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:origin-left after:scale-x-0 after:bg-accent after:transition-transform after:duration-200 after:ease-out hover:text-content aria-selected:font-semibold aria-selected:text-content aria-selected:after:scale-x-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {trailing}
      </div>
      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${selectedTabId}`}
        hidden={isCollapsed}
        // The panel scrolls; reachable by keyboard so its content can be scrolled without a mouse.
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        {isCollapsed ? null : children}
      </div>
    </div>
  );
}
