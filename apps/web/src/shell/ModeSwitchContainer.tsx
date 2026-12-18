import { SegmentedTabs } from "@scalelab/ui";
import { useI18n } from "../i18n";
import { selectMode, useUiStore, type WorkMode } from "../editor/state/ui-store";

/** Id of the region the mode switch controls: the whole workspace under the bar. */
export const WORKSPACE_ID = "workspace";

export function ModeSwitchContainer() {
  const { t } = useI18n();
  const mode = useUiStore(selectMode);
  const setMode = useUiStore((state) => state.setMode);

  return (
    <SegmentedTabs<WorkMode>
      tabs={[
        { id: "build", label: t("mode.build"), icon: "edit" },
        { id: "simulate", label: t("mode.simulate"), icon: "play" },
        { id: "challenge", label: t("mode.challenge"), icon: "check" },
      ]}
      selectedId={mode}
      onSelect={setMode}
      label={t("mode.label")}
      idPrefix="mode"
      controlsId={WORKSPACE_ID}
    />
  );
}
