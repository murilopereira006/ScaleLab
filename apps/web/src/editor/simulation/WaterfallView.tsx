import type { RequestTrace } from "@scalelab/simulation-core";
import { useId, useMemo, useState } from "react";
import { useI18n } from "../../i18n";
import { OUTCOME_SYMBOL, buildWaterfall } from "./waterfall";

interface WaterfallViewProps {
  readonly traces: readonly RequestTrace[];
  readonly nameOfNode: (nodeId: string) => string;
  readonly nameOfClass: (requestClassId: string) => string;
}

/** Traces offered in the list: the most recent ones. */
const LISTED_TRACES = 20;

/**
 * The path of one sampled request through the components, with the time each call took, the time
 * it waited in a queue and the time that was its own. Only a sample of requests is traced, and
 * only nodes simulated request by request produce spans: the view says so.
 */
export function WaterfallView({ traces, nameOfNode, nameOfClass }: WaterfallViewProps) {
  const { t, formatNumber } = useI18n();
  const selectId = useId();
  const [chosen, setChosen] = useState<number | null>(null);
  const listed = useMemo(() => traces.slice(-LISTED_TRACES).reverse(), [traces]);
  const trace = listed.find((entry) => entry.traceId === chosen) ?? listed[0];
  const waterfall = useMemo(() => (trace === undefined ? null : buildWaterfall(trace)), [trace]);
  const ms = (value: number) => formatNumber(value, { maximumFractionDigits: 1 });

  return (
    <section aria-labelledby="sim-waterfall-heading" className="flex flex-col gap-2">
      <h3 id="sim-waterfall-heading" className="font-semibold">
        {t("sim.trace.heading")}
      </h3>
      <p className="text-sm text-content-muted">{t("sim.trace.note")}</p>
      {waterfall === null || trace === undefined ? (
        <p className="text-content-muted">{t("sim.trace.empty")}</p>
      ) : (
        <>
          <label htmlFor={selectId} className="flex flex-wrap items-center gap-2">
            {t("sim.trace.select")}
            <select
              id={selectId}
              value={trace.traceId}
              onChange={(event) => {
                setChosen(Number(event.target.value));
              }}
              className="rounded border border-border bg-surface-raised px-2 py-1"
            >
              {listed.map((entry) => (
                <option key={entry.traceId} value={entry.traceId}>
                  {t("sim.trace.option", {
                    id: entry.traceId,
                    class: nameOfClass(entry.requestClassId),
                    duration: ms(entry.endMs - entry.startMs),
                    outcome: t(`sim.outcome.${entry.outcome}`),
                  })}
                </option>
              ))}
            </select>
          </label>
          <p>
            {t("sim.trace.summary", {
              class: nameOfClass(waterfall.requestClassId),
              total: ms(waterfall.totalMs),
              outcome: t(`sim.outcome.${waterfall.outcome}`),
              weight: formatNumber(waterfall.weight, { maximumFractionDigits: 0 }),
            })}
          </p>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{t("sim.trace.caption")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("sim.trace.col.call")}</th>
                <th scope="col">{t("sim.trace.col.timeline")}</th>
                <th scope="col">{t("sim.trace.col.duration")}</th>
                <th scope="col">{t("sim.trace.col.queue")}</th>
                <th scope="col">{t("sim.trace.col.self")}</th>
                <th scope="col">{t("sim.trace.col.outcome")}</th>
              </tr>
            </thead>
            <tbody>
              {waterfall.rows.map((row) => {
                const total = Math.max(waterfall.totalMs, Number.EPSILON);
                const left = (row.offsetMs / total) * 100;
                const width = Math.max((row.durationMs / total) * 100, 0.5);
                const queued = Math.min(row.queueWaitMs, row.durationMs);
                return (
                  <tr key={row.spanId} className="border-t border-border">
                    <th
                      scope="row"
                      className="font-normal"
                      style={{ paddingLeft: `${String(row.depth * 16)}px` }}
                    >
                      {nameOfNode(row.nodeId)}
                    </th>
                    <td className="w-1/2">
                      <span
                        aria-hidden="true"
                        className="relative block h-3 rounded bg-surface-sunken"
                      >
                        <span
                          className="absolute top-0 flex h-3 overflow-hidden rounded border border-current"
                          style={{ left: `${String(left)}%`, width: `${String(width)}%` }}
                        >
                          <span
                            className="h-full"
                            style={{
                              width: `${String(row.durationMs === 0 ? 0 : (queued / row.durationMs) * 100)}%`,
                              backgroundImage:
                                "repeating-linear-gradient(135deg, currentColor 0 2px, transparent 2px 5px)",
                            }}
                          />
                          <span className="h-full flex-1 bg-current opacity-70" />
                        </span>
                      </span>
                    </td>
                    <td>{ms(row.durationMs)}</td>
                    <td>{ms(row.queueWaitMs)}</td>
                    <td>{ms(row.selfMs)}</td>
                    <td>
                      <span aria-hidden="true">{OUTCOME_SYMBOL[row.outcome]} </span>
                      {t(`sim.outcome.${row.outcome}`)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
