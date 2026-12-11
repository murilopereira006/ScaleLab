import {
  LOG_LEVELS,
  searchLogs,
  type LogLevel,
  type SyntheticLogEntry,
} from "@scalelab/simulation-core";
import { useId, useMemo, useState } from "react";
import { useI18n } from "../../i18n";
import type { Outage } from "./failures";

interface FailureViewProps {
  readonly outages: readonly Outage[];
  readonly logs: readonly SyntheticLogEntry[];
  readonly nameOfNode: (nodeId: string) => string;
}

/** Lines of the log listed at once. */
const LISTED_LINES = 50;

const LEVEL_SYMBOL: Readonly<Record<LogLevel, string>> = { info: "ℹ", warn: "▲", error: "✖" };

/**
 * Which components went down and came back, in words, and the synthetic log of the run with a
 * search by level and text. The log is made up by the simulator and says so.
 */
export function FailureView({ outages, logs, nameOfNode }: FailureViewProps) {
  const { t, formatNumber } = useI18n();
  const levelId = useId();
  const textId = useId();
  const [level, setLevel] = useState<LogLevel>("info");
  const [text, setText] = useState("");
  const seconds = (ms: number) => formatNumber(ms / 1000, { maximumFractionDigits: 1 });
  const lines = useMemo(
    () =>
      searchLogs(logs, { minLevel: level, ...(text === "" ? {} : { text }), limit: LISTED_LINES }),
    [logs, level, text],
  );

  return (
    <section aria-labelledby="sim-failures-heading" className="flex flex-col gap-2">
      <h3 id="sim-failures-heading" className="font-semibold">
        {t("sim.failures.heading")}
      </h3>
      {outages.length === 0 ? (
        <p className="text-content-muted">{t("sim.failures.none")}</p>
      ) : (
        <ul>
          {outages.map((outage) => (
            <li key={`${outage.nodeId}-${String(outage.downFromMs)}`}>
              <span aria-hidden="true">{outage.upAtMs === null ? "⛔ " : "✓ "}</span>
              {outage.upAtMs === null
                ? t("sim.failures.down", {
                    node: nameOfNode(outage.nodeId),
                    from: seconds(outage.downFromMs),
                  })
                : t("sim.failures.recovered", {
                    node: nameOfNode(outage.nodeId),
                    from: seconds(outage.downFromMs),
                    to: seconds(outage.upAtMs),
                    duration: seconds(outage.upAtMs - outage.downFromMs),
                  })}
            </li>
          ))}
        </ul>
      )}

      <h4 className="text-sm font-semibold">{t("sim.log.heading")}</h4>
      <p className="text-sm text-content-muted">{t("sim.log.note")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={levelId} className="flex flex-col gap-1">
          {t("sim.log.level")}
          <select
            id={levelId}
            value={level}
            onChange={(event) => {
              setLevel(LOG_LEVELS.find((entry) => entry === event.target.value) ?? "info");
            }}
            className="rounded border border-border bg-surface-raised px-2 py-1"
          >
            {LOG_LEVELS.map((entry) => (
              <option key={entry} value={entry}>
                {t(`sim.log.level.${entry}`)}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={textId} className="flex flex-col gap-1">
          {t("sim.log.search")}
          <input
            id={textId}
            type="search"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
            className="rounded border border-border bg-surface-raised px-2 py-1"
          />
        </label>
      </div>
      {lines.length === 0 ? (
        <p className="text-content-muted">{t("sim.log.empty")}</p>
      ) : (
        <ol
          aria-label={t("sim.log.heading")}
          className="max-h-48 overflow-y-auto font-mono text-sm"
        >
          {lines.map((line) => (
            <li key={line.id}>
              <span aria-hidden="true">{LEVEL_SYMBOL[line.level]} </span>
              {t("sim.log.line", {
                time: seconds(line.atMs),
                level: t(`sim.log.level.${line.level}`),
                code: line.code,
                message: line.message,
              })}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
