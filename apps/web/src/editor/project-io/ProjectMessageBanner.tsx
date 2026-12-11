import { useI18n } from "../../i18n";

export interface ProjectMessage {
  readonly tone: "error" | "info";
  readonly title: string;
  readonly details: readonly string[];
}

interface ProjectMessageBannerProps {
  readonly message: ProjectMessage;
  readonly onDismiss: () => void;
}

const MAX_VISIBLE_DETAILS = 8;

export function ProjectMessageBanner({ message, onDismiss }: ProjectMessageBannerProps) {
  const { t } = useI18n();
  const visible = message.details.slice(0, MAX_VISIBLE_DETAILS);
  const hiddenCount = message.details.length - visible.length;

  return (
    <div
      role={message.tone === "error" ? "alert" : "status"}
      className={`flex items-start justify-between gap-4 border-b px-4 py-3 text-sm ${
        message.tone === "error" ? "border-danger" : "border-border"
      } bg-surface-raised text-content`}
    >
      <div>
        <p className={`font-semibold ${message.tone === "error" ? "text-danger" : ""}`}>
          {message.title}
        </p>
        {visible.length === 0 ? null : (
          <ul className="mt-1 list-disc pl-5 text-content-muted">
            {visible.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
            {hiddenCount > 0 ? <li>{t("banner.more", { count: hiddenCount })}</li> : null}
          </ul>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 rounded-sm border border-border px-2 py-1 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {t("common.dismiss")}
      </button>
    </div>
  );
}
