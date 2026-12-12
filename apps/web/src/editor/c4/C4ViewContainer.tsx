import { useMemo, useState } from "react";
import { useI18n } from "../../i18n";
import { componentRegistry } from "../component-registry";
import { selectArchitecture, useDocumentStore } from "../state/document-store";
import { buildContainersModel, buildContextModel } from "./c4-model";
import { ContainersView } from "./ContainersView";
import { ContextView } from "./ContextView";

type Level = "context" | "containers";

export function C4ViewContainer() {
  const { t } = useI18n();
  const architecture = useDocumentStore(selectArchitecture);
  const [level, setLevel] = useState<Level>("context");
  // The system the containers view is zoomed on; null shows every system.
  const [focus, setFocus] = useState<string | null>(null);
  const focusedName = architecture.systems.find((system) => system.id === focus)?.name;
  // A system that was deleted while zoomed on falls back to all of them.
  const activeFocus = focusedName === undefined ? null : focus;

  const context = useMemo(() => buildContextModel(architecture), [architecture]);
  const containers = useMemo(
    () => buildContainersModel(architecture, activeFocus),
    [architecture, activeFocus],
  );

  const open = (systemId: string) => {
    setFocus(systemId);
    setLevel("containers");
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-content-muted">{t("c4.note")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label={t("c4.level")} className="flex gap-1">
          {(["context", "containers"] as const).map((entry) => (
            <label
              key={entry}
              className="flex items-center gap-1 rounded border border-border px-2 py-1 has-[:checked]:font-semibold"
            >
              <input
                type="radio"
                name="c4-level"
                checked={level === entry}
                onChange={() => {
                  setLevel(entry);
                  if (entry === "context") {
                    setFocus(null);
                  }
                }}
              />
              {t(entry === "context" ? "c4.level.context" : "c4.level.containers")}
            </label>
          ))}
        </div>
        {level === "containers" && activeFocus !== null ? (
          <>
            <span className="text-sm text-content-muted">
              {t("c4.zoomedOn", { name: focusedName ?? "" })}
            </span>
            <button
              type="button"
              className="rounded border border-border px-2 py-1"
              onClick={() => {
                setFocus(null);
              }}
            >
              {t("c4.showAll")}
            </button>
          </>
        ) : null}
      </div>
      {level === "context" ? (
        <ContextView model={context} onOpenSystem={open} />
      ) : (
        <ContainersView
          model={containers}
          nameOfType={(componentType) =>
            componentRegistry.get(componentType as never)?.displayName ?? componentType
          }
          onOpenSystem={open}
        />
      )}
    </div>
  );
}
