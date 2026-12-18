import { Button } from "@scalelab/ui";
import { useI18n } from "../i18n";
import { useUiStore } from "../editor/state/ui-store";
import { useSimulationStore } from "../simulation";

/**
 * Says why the canvas does not move while simulating, and offers the way out: stop the run, if
 * one is going on, and go back to building. The next run starts again from the beginning.
 */
export function LockedCanvasNotice() {
  const { t } = useI18n();
  const status = useSimulationStore((state) => state.status);
  const cancel = useSimulationStore((state) => state.cancel);
  const setMode = useUiStore((state) => state.setMode);

  return (
    <div className="enter-from-top flex items-center gap-3 rounded-[2px] border border-border-subtle bg-surface-raised py-1 pr-1 pl-3 text-sm shadow-sm">
      <span className="text-content-muted">{t("shell.readOnly")}</span>
      <Button
        variant="secondary"
        size="sm"
        icon="edit"
        onClick={() => {
          if (status === "running" || status === "paused") {
            cancel();
          }
          setMode("build");
        }}
      >
        {t("shell.stopAndEdit")}
      </Button>
    </div>
  );
}
