import { Button } from "@scalelab/ui";
import { useI18n } from "../i18n";
import { useUiStore } from "../editor/state/ui-store";
import { useProjectIssues } from "../editor/validation/ValidationPanelContainer";

/**
 * Whether the project can be simulated, always in view. With something missing, it opens the
 * checklist that says what and where.
 */
export function ReadinessBadgeContainer() {
  const { t } = useI18n();
  const issueCount = useProjectIssues().length;
  const setActivePanelTab = useUiStore((state) => state.setActivePanelTab);
  const isReady = issueCount === 0;

  return (
    <Button
      variant="shell"
      size="sm"
      icon={isReady ? "check" : "warning"}
      onClick={() => {
        setActivePanelTab("validation");
      }}
      data-ready={isReady}
      className="data-[ready=false]:[--sl-icon-signal:var(--sl-color-load-busy)] data-[ready=false]:text-[var(--sl-color-load-busy)]"
    >
      {isReady ? t("shell.readiness.ready") : t("shell.readiness.issues", { count: issueCount })}
    </Button>
  );
}
