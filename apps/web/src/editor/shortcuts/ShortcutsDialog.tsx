import { useEffect, useId, useRef } from "react";
import { useI18n } from "../../i18n";
import { SHORTCUTS, describeKeys, isMacPlatform } from "./shortcut-catalog";

interface ShortcutsDialogProps {
  readonly onClose: () => void;
}

/** The list of keyboard shortcuts, as a modal that Escape or the button closes. */
export function ShortcutsDialog({ onClose }: ShortcutsDialogProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const isMac = isMacPlatform();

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
    closeRef.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-w-md rounded-md border border-border bg-surface-raised p-5 text-content shadow-md backdrop:bg-black/40"
    >
      <h2 id={titleId} className="text-lg font-semibold">
        {t("shortcuts.title")}
      </h2>
      <p className="mt-1 text-sm text-content-muted">{t("shortcuts.note")}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.id} className="contents">
            <dt>
              <kbd className="rounded-sm border border-border bg-surface px-1 font-mono">
                {describeKeys(shortcut.keys, isMac)}
              </kbd>
            </dt>
            <dd>{t(shortcut.label)}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          ref={closeRef}
          onClick={onClose}
          className="rounded-sm border border-border bg-surface px-3 py-1 text-sm hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          {t("shortcuts.close")}
        </button>
      </div>
    </dialog>
  );
}
