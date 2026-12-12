import { useState } from "react";
import { useI18n } from "../../i18n";

export interface SystemRow {
  readonly id: string;
  readonly name: string;
  /** Components that belong to the system. */
  readonly memberCount: number;
  /** How much of the selection is in the system. */
  readonly selection: "all" | "some" | "none";
}

interface SystemsPanelProps {
  readonly systems: readonly SystemRow[];
  /** Components selected on the canvas, which the checkboxes act on. */
  readonly selectedCount: number;
  readonly defaultName: string;
  readonly onAdd: (name: string) => void;
  readonly onRename: (id: string, name: string) => void;
  readonly onDelete: (id: string) => void;
  readonly onToggle: (id: string, isMember: boolean) => void;
}

const FIELD = "rounded border border-border bg-surface-raised px-2 py-1";
const BUTTON = "rounded border border-border px-2 py-1 disabled:opacity-50";

export function SystemsPanel({
  systems,
  selectedCount,
  defaultName,
  onAdd,
  onRename,
  onDelete,
  onToggle,
}: SystemsPanelProps) {
  const { t } = useI18n();
  const [name, setName] = useState("");

  return (
    <div className="flex flex-col gap-3">
      <p className="text-content-muted">{t("systems.note")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          {t("systems.name")}
          <input
            className={FIELD}
            value={name}
            placeholder={defaultName}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </label>
        <button
          type="button"
          className={BUTTON}
          onClick={() => {
            onAdd(name.trim() === "" ? defaultName : name.trim());
            setName("");
          }}
        >
          {t("systems.add")}
        </button>
      </div>

      {systems.length === 0 ? (
        <p className="text-content-muted">{t("systems.empty")}</p>
      ) : (
        <>
          <p className="text-sm text-content-muted">
            {selectedCount === 0
              ? t("systems.noSelection")
              : t("systems.selection", { count: selectedCount })}
          </p>
          <ul aria-label={t("systems.listLabel")} className="flex flex-col gap-2">
            {systems.map((system) => (
              <li key={system.id} className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={selectedCount === 0}
                    checked={system.selection === "all"}
                    ref={(element) => {
                      if (element !== null) {
                        element.indeterminate = system.selection === "some";
                      }
                    }}
                    onChange={(event) => {
                      onToggle(system.id, event.target.checked);
                    }}
                    aria-label={t("systems.membership", { name: system.name })}
                  />
                </label>
                <input
                  className={FIELD}
                  aria-label={t("systems.rename", { name: system.name })}
                  value={system.name}
                  onChange={(event) => {
                    if (event.target.value.trim() !== "") {
                      onRename(system.id, event.target.value);
                    }
                  }}
                />
                <span className="text-sm text-content-muted">
                  {t("systems.members", { count: system.memberCount })}
                </span>
                <button
                  type="button"
                  className={BUTTON}
                  onClick={() => {
                    onDelete(system.id);
                  }}
                >
                  {t("systems.delete", { name: system.name })}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
