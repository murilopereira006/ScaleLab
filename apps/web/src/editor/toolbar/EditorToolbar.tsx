import { useI18n } from "../../i18n";

interface EditorToolbarProps {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Describes the step each button would affect, for example "Add Cache". */
  readonly undoLabel: string | null;
  readonly redoLabel: string | null;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onArrange: () => void;
  readonly onShowShortcuts: () => void;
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
  onShowShortcuts,
}: EditorToolbarProps) {
  const { t } = useI18n();

  return (
    <div role="toolbar" aria-label={t("toolbar.label")} className="flex flex-wrap gap-2">
      <button
        type="button"
        className={buttonClassName}
        disabled={!canUndo}
        title={
          undoLabel === null ? t("toolbar.undoNothing") : t("toolbar.undoStep", { step: undoLabel })
        }
        onClick={onUndo}
      >
        {t("toolbar.undo")}
      </button>
      <button
        type="button"
        className={buttonClassName}
        disabled={!canRedo}
        title={
          redoLabel === null ? t("toolbar.redoNothing") : t("toolbar.redoStep", { step: redoLabel })
        }
        onClick={onRedo}
      >
        {t("toolbar.redo")}
      </button>
      <button
        type="button"
        className={buttonClassName}
        title={t("toolbar.arrangeTitle")}
        onClick={onArrange}
      >
        {t("toolbar.arrange")}
      </button>
      <button
        type="button"
        className={buttonClassName}
        title={t("toolbar.shortcutsTitle")}
        onClick={onShowShortcuts}
      >
        {t("toolbar.shortcuts")}
      </button>
    </div>
  );
}
