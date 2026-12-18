import { useId } from "react";
import { useI18n } from "../../i18n";
import type { AcceptedIntervention } from "../../simulation";
import { describeIntervention } from "./describe-intervention";

interface TimelineControlsProps {
  readonly timeMs: number;
  readonly durationMs: number;
  readonly interventions: readonly AcceptedIntervention[];
  readonly nameOfNode: (nodeId: string) => string;
}

/**
 * The progress of the run, with a mark where each intervention took effect, and the list of
 * interventions. Playing, pausing and the speed are in the run bar over the canvas.
 */
export function TimelineControls({
  timeMs,
  durationMs,
  interventions,
  nameOfNode,
}: TimelineControlsProps) {
  const { t, formatNumber } = useI18n();
  const progressId = useId();
  const seconds = (ms: number) => formatNumber(ms / 1000, { maximumFractionDigits: 1 });
  const fraction = durationMs > 0 ? Math.min(1, timeMs / durationMs) : 0;

  return (
    <section aria-labelledby={progressId} className="flex flex-col gap-2">
      <h3 id={progressId} className="font-semibold">
        {t("sim.timeline.heading")}
      </h3>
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
