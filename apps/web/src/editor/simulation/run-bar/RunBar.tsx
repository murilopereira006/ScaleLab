import { Metric, type MetricState } from "@scalelab/ui";
import { useI18n } from "../../../i18n";
import type { SimulationStatus } from "../../../simulation";
import type { ReactNode } from "react";
import { HIGH_SERVED_RATE, POOR_SERVED_RATE, type RunFigures } from "./run-figures";

interface RunBarProps {
  readonly status: SimulationStatus;
  readonly figures: RunFigures;
  readonly timeMs: number;
  readonly durationMs: number;
  /** The step of the run being shown, once it has one. */
  readonly step: { readonly index: number; readonly count: number } | null;
  /** Run, pause, stop and speed. */
  readonly controls: ReactNode;
  /** False while the project is missing something a simulation needs. */
  readonly canRun: boolean;
}

function servedState(servedRate: number | null): MetricState {
  if (servedRate === null) {
    return "neutral";
  }
  if (servedRate >= HIGH_SERVED_RATE) {
    return "good";
  }
  return servedRate < POOR_SERVED_RATE ? "bad" : "neutral";
}

/**
 * The headline of the run over the canvas: how much of the traffic was served first, then what
 * was lost, the latency, the throughput and the virtual time. Losing few requests is the point,
 * so the served rate leads and is the largest figure.
 */
export function RunBar({
  status,
  figures,
  timeMs,
  durationMs,
  step,
  controls,
  canRun,
}: RunBarProps) {
  const { t, formatNumber } = useI18n();
  const dash = t("hud.none");
  const hasStarted = status !== "idle";
  const percent = (value: number | null) =>
    value === null
      ? dash
      : formatNumber(value * 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const whole = (value: number | null) =>
    value === null ? dash : formatNumber(value, { maximumFractionDigits: 0 });

  return (
    <section
      aria-label={t("hud.label")}
      className="enter-from-top flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-border-subtle bg-surface-raised px-4 py-3"
    >
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <Metric
          isLead
          label={t("hud.served")}
          value={percent(figures.servedRate)}
          unit="%"
          state={servedState(figures.servedRate)}
          note={t("hud.servedTarget", {
            target: formatNumber(HIGH_SERVED_RATE * 100, { maximumFractionDigits: 1 }),
          })}
        />
        <Metric
          label={t("hud.lost")}
          value={hasStarted ? whole(figures.lost) : dash}
          unit={t("hud.unit.requests")}
          state={figures.lost > 0 ? "bad" : "neutral"}
        />
        <Metric
          label={t("hud.latency")}
          value={whole(figures.meanLatencyMs)}
          unit={t("hud.unit.milliseconds")}
        />
        <Metric
          label={t("hud.throughput")}
          value={whole(figures.throughputPerSecond)}
          unit={t("hud.unit.perSecond")}
        />
        <Metric
          label={t("hud.time")}
          value={
            hasStarted
              ? t("hud.timeValue", {
                  time: formatNumber(timeMs / 1000, { maximumFractionDigits: 0 }),
                  duration: formatNumber(durationMs / 1000, { maximumFractionDigits: 0 }),
                })
              : dash
          }
          unit={t("hud.unit.seconds")}
        />
      </div>
      <div className="flex flex-col items-end gap-1.5">
        {controls}
        <p role="status" className="label-mono text-content-muted">
          {canRun
            ? [
                t(`sim.status.${status}`),
                ...(step === null
                  ? []
                  : [
                      t("sim.progress", {
                        step: step.index,
                        steps: step.count,
                        time: formatNumber(timeMs / 1000, { maximumFractionDigits: 1 }),
                      }),
                    ]),
              ].join(" · ")
            : t("sim.incomplete")}
        </p>
      </div>
    </section>
  );
}
