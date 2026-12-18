import { Button, Popover } from "@scalelab/ui";
import { useI18n } from "../i18n";
import { useUiStore } from "../editor/state/ui-store";

export function HelpMenuContainer() {
  const { t } = useI18n();
  const openShortcuts = useUiStore((state) => state.openShortcuts);
  const showSheet = useUiStore((state) => state.showSheet);

  return (
    <Popover label={t("shell.help")} icon="help" iconOnly variant="shell" align="end">
      {(close) => (
        <>
          <Button
            variant="ghost"
            className="justify-start"
            onClick={() => {
              close();
              showSheet("reference");
            }}
          >
            {t("menu.reference")}
          </Button>
          <Button
            variant="ghost"
            className="justify-start"
            onClick={() => {
              close();
              openShortcuts();
            }}
          >
            {t("menu.shortcuts")}
          </Button>
        </>
      )}
    </Popover>
  );
}
