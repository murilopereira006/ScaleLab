import { SideSheet } from "@scalelab/ui";
import { lazy, Suspense } from "react";
import { useI18n } from "../i18n";
import { selectOpenSheet, useUiStore, type SheetId } from "../editor/state/ui-store";

const ReferencePanel = lazy(() =>
  import("../editor/reference/ReferencePanel").then((module) => ({
    default: module.ReferencePanel,
  })),
);
const C4ViewContainer = lazy(() =>
  import("../editor/c4/C4ViewContainer").then((module) => ({ default: module.C4ViewContainer })),
);

function SheetContent({ sheet }: { readonly sheet: SheetId }) {
  switch (sheet) {
    case "reference":
      return <ReferencePanel />;
    case "c4":
      return <C4ViewContainer />;
  }
}

/** Shows the reference material the bar's menus open, one sheet at a time. */
export function SheetHostContainer() {
  const { t } = useI18n();
  const sheet = useUiStore(selectOpenSheet);
  const closeSheet = useUiStore((state) => state.closeSheet);

  if (sheet === null) {
    return null;
  }
  const titles: Readonly<Record<SheetId, string>> = {
    reference: t("menu.reference"),
    c4: t("menu.c4"),
  };

  return (
    <SideSheet title={titles[sheet]} closeLabel={t("sheet.close")} onClose={closeSheet}>
      <Suspense
        fallback={
          <p role="status" className="text-content-muted">
            {t("panel.loading")}
          </p>
        }
      >
        <SheetContent sheet={sheet} />
      </Suspense>
    </SideSheet>
  );
}
