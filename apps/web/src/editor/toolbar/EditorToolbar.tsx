import { Button } from "@scalelab/ui";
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

/**
 * The canvas's own tools, floating over its corner: undo and redo with the step they affect,
 * automatic arrangement and the list of shortcuts. Icons carry the look; each button keeps its
 * name for assistive technology and a title with its shortcut.
 */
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
    <div
      role="toolbar"
      aria-label={t("toolbar.label")}
      className="flex items-center gap-0.5 rounded-[2px] border border-border-subtle bg-surface-raised p-1 shadow-sm"
    >
      <Button
        variant="ghost"
        size="sm"
        icon="undo"
        iconOnly
        disabled={!canUndo}
        title={
          undoLabel === null ? t("toolbar.undoNothing") : t("toolbar.undoStep", { step: undoLabel })
        }
        onClick={onUndo}
      >
        {t("toolbar.undo")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon="redo"
        iconOnly
        disabled={!canRedo}
        title={
          redoLabel === null ? t("toolbar.redoNothing") : t("toolbar.redoStep", { step: redoLabel })
        }
        onClick={onRedo}
      >
        {t("toolbar.redo")}
      </Button>
      <span aria-hidden="true" className="mx-1 h-4 w-px bg-border-subtle" />
      <Button
        variant="ghost"
        size="sm"
        icon="arrange"
        title={t("toolbar.arrangeTitle")}
        onClick={onArrange}
      >
        {t("toolbar.arrange")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon="help"
        iconOnly
        title={t("toolbar.shortcutsTitle")}
        onClick={onShowShortcuts}
      >
        {t("toolbar.shortcuts")}
      </Button>
    </div>
  );
}
