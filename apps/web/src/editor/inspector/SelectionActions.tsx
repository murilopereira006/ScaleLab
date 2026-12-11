import { useI18n } from "../../i18n";

interface SelectionActionsProps {
  readonly selectedCount: number;
  readonly onDuplicate: () => void;
  readonly onDelete: () => void;
}

export function SelectionActions({ selectedCount, onDuplicate, onDelete }: SelectionActionsProps) {
  const { t } = useI18n();

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 text-sm">
      <p className="text-content-muted">{t("selection.count", { count: selectedCount })}</p>
      <button
        type="button"
        onClick={onDuplicate}
        className="rounded-sm border border-border bg-surface px-2 py-1 text-content hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {t("selection.duplicate")}
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="rounded-sm border border-danger bg-surface px-2 py-1 text-danger hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {t("selection.delete")}
      </button>
    </div>
  );
}
