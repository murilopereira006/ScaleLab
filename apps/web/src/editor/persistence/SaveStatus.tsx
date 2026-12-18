import { useI18n } from "../../i18n";
import type { PersistenceStatus } from "./persistence-status";

interface SaveStatusProps {
  readonly status: PersistenceStatus;
  /** Classes for the text when nothing is wrong; a problem is always shown in the danger color. */
  readonly className?: string;
}

/** Always visible, and announced politely when it changes. */
export function SaveStatus({ status, className = "text-sm text-content-muted" }: SaveStatusProps) {
  const { t } = useI18n();
  const isProblem = status.kind === "save-failed" || status.kind === "restore-failed";
  const text = {
    restoring: t("save.restoring"),
    saving: t("save.saving"),
    saved: t("save.saved"),
    "save-failed": t("save.saveFailed"),
    "restore-failed": t("save.restoreFailed"),
  }[status.kind];

  return (
    <p
      role={isProblem ? "alert" : "status"}
      className={`max-w-md ${isProblem ? "text-sm text-danger" : className}`}
    >
      {text}
    </p>
  );
}
