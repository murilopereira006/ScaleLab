import { useId } from "react";
import { useI18n } from "../../i18n";
import type { AcceptedIntervention, SimulationStatus } from "../../simulation";
import { describeIntervention } from "./describe-intervention";

/** Playback speeds offered, in virtual milliseconds per real millisecond. */
export const SPEED_OPTIONS: readonly number[] = [
  0.25,
  0.5,
  1,
  2,
  5,
  10,
  50,
  Number.POSITIVE_INFINITY,
];

interface TimelineControlsProps {
  readonly status: SimulationStatus;
  readonly speed: number;
  readonly timeMs: number;
  readonly durationMs: number;
  readonly interventions: readonly AcceptedIntervention[];
  readonly nameOfNode: (nodeId: string) => string;
  readonly onPause: () => void;
  readonly onResume: () => void;
  readonly onStop: () => void;
  readonly onSpeed: (factor: number) => void;
}

/**
 * Play, pause and speed of the playback, and the progress of the run with a mark where each
 * intervention took effect. The speed only paces the animation: it never changes a result.
 */
export function TimelineControls({
  status,
  speed,
  timeMs,
  durationMs,
  interventions,
  nameOfNode,
  onPause,
  onResume,
  onStop,
  onSpeed,
}: TimelineControlsProps) {
  const { t, formatNumber } = useI18n();
  const speedId = useId();
  const progressId = useId();
  const seconds = (ms: number) => formatNumber(ms / 1000, { maximumFractionDigits: 1 });
  const live = status === "running" || status === "paused";
  const fraction = durationMs > 0 ? Math.min(1, timeMs / durationMs) : 0;

  return (
    <section aria-labelledby={progressId} className="flex flex-col gap-2">
      <h3 id={progressId} className="font-semibold">
        {t("sim.timeline.heading")}
      </h3>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!live}
          onClick={status === "paused" ? onResume : onPause}
          className="rounded border border-border bg-surface-raised px-3 py-1 font-medium disabled:opacity-50"
        >
          {status === "paused" ? t("sim.timeline.resume") : t("sim.timeline.pause")}
        </button>
        <button
          type="button"
          disabled={!live}
          onClick={onStop}
          className="rounded border border-border bg-surface-raised px-3 py-1 font-medium disabled:opacity-50"
        >
          {t("sim.timeline.stop")}
        </button>
        <label htmlFor={speedId} className="flex items-center gap-2">
          {t("sim.timeline.speed")}
          <select
            id={speedId}
            value={String(speed)}
            onChange={(event) => {
              onSpeed(Number(event.target.value));
            }}
            className="rounded border border-border bg-surface-raised px-2 py-1"
          >
            {SPEED_OPTIONS.map((option) => (
              <option key={option} value={String(option)}>
                {Number.isFinite(option)
                  ? t("sim.timeline.speedOption", { factor: formatNumber(option) })
                  : t("sim.timeline.speedMax")}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="relative pt-3">
        <progress
          aria-label={t("sim.timeline.progress")}
          aria-valuetext={t("sim.timeline.time", {
            time: seconds(timeMs),
            total: seconds(durationMs),
          })}
          max={durationMs > 0 ? durationMs : 1}
          value={Math.min(timeMs, durationMs)}
          className="h-2 w-full"
        />
        {interventions.map((entry) => (
          <span
            key={entry.id}
            aria-hidden="true"
            title={
              entry.intervention === null
                ? entry.id
                : describeIntervention(
                    entry.intervention,
                    seconds(entry.effectiveFromMs),
                    nameOfNode,
                    t,
                  )
            }
            className="absolute top-0 -translate-x-1/2 text-xs leading-none"
            style={{
              left: `${String(durationMs > 0 ? Math.min(1, entry.effectiveFromMs / durationMs) * 100 : 0)}%`,
            }}
          >
            ▼
          </span>
        ))}
      </div>
      <p className="text-sm" data-fraction={fraction}>
        {t("sim.timeline.time", { time: seconds(timeMs), total: seconds(durationMs) })}
      </p>
      <h4 className="text-sm font-semibold">{t("sim.timeline.interventions")}</h4>
      {interventions.length === 0 ? (
        <p className="text-sm text-content-muted">{t("sim.timeline.noInterventions")}</p>
      ) : (
        <ol className="list-decimal pl-5 text-sm">
          {interventions.map((entry) => (
            <li key={entry.id}>
              {entry.intervention === null
                ? entry.id
                : describeIntervention(
                    entry.intervention,
                    seconds(entry.effectiveFromMs),
                    nameOfNode,
                    t,
                  )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
