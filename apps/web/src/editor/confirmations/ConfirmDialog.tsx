import { useEffect, useId, useRef } from "react";
import { useI18n } from "../../i18n";

export interface Confirmation {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
}

interface ConfirmDialogProps {
  readonly confirmation: Confirmation;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/**
 * Modal confirmation for destructive actions. Cancel has the initial focus, so pressing Enter
 * right away never destroys anything, and Escape cancels.
 */
export function ConfirmDialog({ confirmation, onConfirm, onCancel }: ConfirmDialogProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null || dialog.open) {
      return;
    }
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    cancelButtonRef.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      className="m-auto max-w-md rounded-md border border-border bg-surface-raised p-5 text-content shadow-md backdrop:bg-black/40"
    >
      <h2 id={titleId} className="text-lg font-semibold">
        {confirmation.title}
      </h2>
      <p id={messageId} className="mt-2 text-sm text-content-muted">
        {confirmation.message}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          ref={cancelButtonRef}
          onClick={onCancel}
          className="rounded-sm border border-border bg-surface px-3 py-1 text-sm hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          {t("confirm.cancel")}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-sm border border-danger bg-surface px-3 py-1 text-sm font-semibold text-danger hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          {confirmation.confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
