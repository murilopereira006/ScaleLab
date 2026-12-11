import { useI18n } from "../../i18n";

interface CanvasNoticeProps {
  readonly message: string;
  readonly onDismiss: () => void;
}

/** Explains why an action was rejected. Announced to assistive technology when it appears. */
export function CanvasNotice({ message, onDismiss }: CanvasNoticeProps) {
  const { t } = useI18n();

  return (
    <div
      role="alert"
      className="absolute bottom-4 left-1/2 z-10 flex max-w-md -translate-x-1/2 items-start gap-3 rounded-md border border-danger bg-surface-raised p-3 text-sm text-content shadow-md"
    >
      <p>
        <strong className="text-danger">{t("canvas.notice.title")}</strong> {message}
      </p>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded-sm border border-border px-2 py-1 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {t("common.dismiss")}
      </button>
    </div>
  );
}
