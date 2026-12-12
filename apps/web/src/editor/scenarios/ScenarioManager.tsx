import { useState } from "react";
import { useI18n } from "../../i18n";
import { SCENARIO_METRICS, bestColumns, type ScenarioMetric } from "./scenario-metrics";

/** One column of the comparison: a project, what it was run with, and what it measured. */
export interface ScenarioColumn {
  readonly id: string;
  readonly name: string;
  readonly seed: number;
  readonly peakRatePerSecond: number;
  readonly metrics: Readonly<Record<ScenarioMetric, number | null>>;
}

export interface ScenarioRow {
  readonly id: string;
  readonly name: string;
  readonly nodeCount: number;
  readonly seed: number;
  readonly peakRatePerSecond: number;
}

export type ScenarioComparison =
  | { readonly status: "running" }
  | { readonly status: "failed"; readonly message: string }
  | {
      readonly status: "done";
      readonly columns: readonly ScenarioColumn[];
      readonly currency: string | null;
    };

interface ScenarioManagerProps {
  readonly scenarios: readonly ScenarioRow[];
  readonly maxScenarios: number;
  readonly defaultName: string;
  readonly selected: ReadonlySet<string>;
  readonly onToggle: (id: string) => void;
  readonly onClone: (name: string) => void;
  readonly onOpen: (id: string) => void;
  readonly onDelete: (id: string) => void;
  readonly onCompare: () => void;
  readonly comparison: ScenarioComparison | null;
}

const BUTTON =
  "rounded border border-border bg-surface-raised px-3 py-1 font-medium disabled:opacity-50";

export function ScenarioManager({
  scenarios,
  maxScenarios,
  defaultName,
  selected,
  onToggle,
  onClone,
  onOpen,
  onDelete,
  onCompare,
  comparison,
}: ScenarioManagerProps) {
  const { t, formatNumber } = useI18n();
  const [name, setName] = useState("");
  const full = scenarios.length >= maxScenarios;
  const shownName = name === "" ? defaultName : name;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-content-muted">{t("scenarios.note")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          {t("scenarios.cloneName")}
          <input
            className="rounded border border-border bg-surface-raised px-2 py-1"
            value={shownName}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </label>
        <button
          type="button"
          className={BUTTON}
          disabled={full || shownName.trim() === ""}
          onClick={() => {
            onClone(shownName.trim());
            setName("");
          }}
        >
          {t("scenarios.clone")}
        </button>
      </div>
      {full ? <p className="text-sm">{t("scenarios.full", { max: maxScenarios })}</p> : null}

      {scenarios.length === 0 ? (
        <p className="text-content-muted">{t("scenarios.empty")}</p>
      ) : (
        <>
          <p className="text-sm text-content-muted">{t("scenarios.openWarning")}</p>
          <ul aria-label={t("scenarios.listLabel")} className="flex flex-col gap-2">
            {scenarios.map((scenario) => (
              <li
                key={scenario.id}
                className="flex flex-wrap items-center gap-3 rounded border border-border p-2"
              >
                <input
                  type="checkbox"
                  aria-label={t("scenarios.compareWith", { name: scenario.name })}
                  checked={selected.has(scenario.id)}
                  onChange={() => {
                    onToggle(scenario.id);
                  }}
                />
                <span className="font-medium">{scenario.name}</span>
                <span className="text-sm text-content-muted">
                  {t("scenarios.summary", {
                    nodes: scenario.nodeCount,
                    seed: scenario.seed,
                    rate: formatNumber(scenario.peakRatePerSecond, { maximumFractionDigits: 1 }),
                  })}
                </span>
                <button
                  type="button"
                  className={BUTTON}
                  aria-label={t("scenarios.open", { name: scenario.name })}
                  onClick={() => {
                    onOpen(scenario.id);
                  }}
                >
                  {t("scenarios.open", { name: scenario.name })}
                </button>
                <button
                  type="button"
                  className={BUTTON}
                  aria-label={t("scenarios.delete", { name: scenario.name })}
                  onClick={() => {
                    onDelete(scenario.id);
                  }}
                >
                  {t("scenarios.delete", { name: scenario.name })}
                </button>
              </li>
            ))}
          </ul>
          <div>
            <button
              type="button"
              className={BUTTON}
              disabled={selected.size === 0 || comparison?.status === "running"}
              onClick={onCompare}
            >
              {t("scenarios.compare")}
            </button>
          </div>
        </>
      )}

      {comparison === null ? null : comparison.status === "running" ? (
        <p role="status">{t("scenarios.comparing")}</p>
      ) : comparison.status === "failed" ? (
        <p role="alert" className="text-danger">
          {t("scenarios.failed", { message: comparison.message })}
        </p>
      ) : (
        <section aria-labelledby="scenarios-result" className="flex flex-col gap-2">
          <h3 id="scenarios-result" className="font-semibold">
            {t("scenarios.result.heading")}
          </h3>
          <p className="text-sm text-content-muted">{t("scenarios.result.note")}</p>
          {new Set(
            comparison.columns.map(
              (column) => `${String(column.seed)}/${String(column.peakRatePerSecond)}`,
            ),
          ).size > 1 ? (
            <p className="text-sm font-medium">{t("scenarios.result.differs")}</p>
          ) : null}
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th scope="col">{t("scenarios.result.metric")}</th>
                {comparison.columns.map((column) => (
                  <th key={column.id} scope="col">
                    {column.name}
                    <br />
                    <span className="font-normal text-content-muted">
                      {t("scenarios.result.seedLoad", {
                        seed: column.seed,
                        rate: formatNumber(column.peakRatePerSecond, { maximumFractionDigits: 1 }),
                      })}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SCENARIO_METRICS.map((metric) => {
                const values = comparison.columns.map((column) => column.metrics[metric]);
                const best = bestColumns(metric, values);
                return (
                  <tr key={metric} className="border-t border-border">
                    <th scope="row" className="font-normal">
                      {t(`scenarios.metric.${metric}`)}
                    </th>
                    {values.map((value, index) => (
                      <td key={comparison.columns[index]?.id}>
                        {value === null
                          ? t("scenarios.result.unknown")
                          : metric === "success-ratio" || metric === "max-utilization"
                            ? formatNumber(value, { style: "percent", maximumFractionDigits: 1 })
                            : metric.startsWith("cost") && comparison.currency !== null
                              ? formatNumber(value, {
                                  style: "currency",
                                  currency: comparison.currency,
                                })
                              : formatNumber(value, { maximumFractionDigits: 1 })}
                        {best.includes(index) ? (
                          <strong>
                            {" "}
                            <span aria-hidden="true">★</span> {t("scenarios.result.best")}
                          </strong>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
