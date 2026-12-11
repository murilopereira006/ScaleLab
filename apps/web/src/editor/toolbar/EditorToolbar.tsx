interface EditorToolbarProps {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Describes the step each button would affect, for example "Add Cache". */
  readonly undoLabel: string | null;
  readonly redoLabel: string | null;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onArrange: () => void;
}

const buttonClassName =
  "rounded-sm border border-border bg-surface px-2 py-1 text-sm text-content hover:bg-surface-sunken disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function EditorToolbar({
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  onArrange,
}: EditorToolbarProps) {
  return (
    <div role="toolbar" aria-label="Editor actions" className="flex gap-2">
      <button
        type="button"
        className={buttonClassName}
        disabled={!canUndo}
        title={undoLabel === null ? "Nothing to undo (Ctrl+Z)" : `Undo ${undoLabel} (Ctrl+Z)`}
        onClick={onUndo}
      >
        Undo
      </button>
      <button
        type="button"
        className={buttonClassName}
        disabled={!canRedo}
        title={
          redoLabel === null ? "Nothing to redo (Ctrl+Shift+Z)" : `Redo ${redoLabel} (Ctrl+Shift+Z)`
        }
        onClick={onRedo}
      >
        Redo
      </button>
      <button
        type="button"
        className={buttonClassName}
        title="Arrange the diagram in columns that follow the connections"
        onClick={onArrange}
      >
        Arrange
      </button>
    </div>
  );
}
