import { useMemo } from "react";
import { useI18n } from "../../i18n";
import { selectArchitecture, useDocumentStore } from "../state/document-store";
import { buildContextModel } from "./c4-model";
import { ContextView } from "./ContextView";

export function C4ViewContainer() {
  const { t } = useI18n();
  const architecture = useDocumentStore(selectArchitecture);
  const model = useMemo(() => buildContextModel(architecture), [architecture]);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-content-muted">{t("c4.note")}</p>
      <ContextView model={model} />
    </div>
  );
}
