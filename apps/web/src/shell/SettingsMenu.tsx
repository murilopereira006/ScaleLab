import { Popover } from "@scalelab/ui";
import { LanguageSelect, useI18n } from "../i18n";
import { MotionToggleContainer } from "../motion";
import { ThemeToggleContainer } from "../theme";

/** Preferences of this browser: language, theme and motion. None of them belong to a project. */
export function SettingsMenu() {
  const { t } = useI18n();

  return (
    <Popover label={t("shell.settings")} icon="settings" iconOnly variant="shell" align="end">
      {() => (
        <div className="flex flex-col gap-3 p-1 [&>div]:justify-between">
          <LanguageSelect />
          <ThemeToggleContainer />
          <MotionToggleContainer />
        </div>
      )}
    </Popover>
  );
}
