interface SelectionActionsProps {
  readonly selectedCount: number;
  readonly onDuplicate: () => void;
}

export function SelectionActions({ selectedCount, onDuplicate }: SelectionActionsProps) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 pb-3 text-sm">
      <p className="text-content-muted">
        {selectedCount === 1 ? "1 component selected" : `${selectedCount} components selected`}
      </p>
      <button
        type="button"
        onClick={onDuplicate}
        className="rounded-sm border border-border bg-surface px-2 py-1 text-content hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        Duplicate
      </button>
    </div>
  );
}
