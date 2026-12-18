import { Button } from "@scalelab/ui";
import { useId } from "react";
import { useI18n } from "../../../i18n";
import type { SimulationStatus } from "../../../simulation";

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

interface RunControlsProps {
  readonly status: SimulationStatus;
  readonly speed: number;
  /** False while the project is missing something a simulation needs. */
  readonly canRun: boolean;
  readonly onRun: () => void;
  readonly onPause: () => void;
  readonly onResume: () => void;
  readonly onStop: () => void;
  readonly onSpeed: (factor: number) => void;
}

/**
 * Run, pause, stop and the speed of the playback. Running is the one main action of the mode, so
 * it is the primary button while nothing plays; once a run is going, pausing takes its place.
 * The speed only paces the animation: it never changes a result.
 */
export function RunControls({
  status,
  speed,
  canRun,
  onRun,
  onPause,
  onResume,
  onStop,
  onSpeed,
}: RunControlsProps) {
  const { t, formatNumber } = useI18n();
  const speedId = useId();
  const live = status === "running" || status === "paused";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant={live ? "secondary" : "primary"}
        icon="play"
        onClick={onRun}
        disabled={!canRun}
      >
        {t("sim.run")}
      </Button>
      <Button
        variant={live ? "primary" : "secondary"}
        icon={status === "paused" ? "play" : "pause"}
        disabled={!live}
        onClick={status === "paused" ? onResume : onPause}
      >
        {status === "paused" ? t("sim.timeline.resume") : t("sim.timeline.pause")}
      </Button>
      <Button icon="stop" disabled={!live} onClick={onStop}>
        {t("sim.timeline.stop")}
      </Button>
      <label
        htmlFor={speedId}
        className="label-mono ml-2 flex items-center gap-2 text-content-muted"
      >
        {t("sim.timeline.speed")}
        <select
          id={speedId}
          value={String(speed)}
          onChange={(event) => {
            onSpeed(Number(event.target.value));
          }}
          className="border border-border bg-surface-raised px-2 py-1 font-sans text-sm text-content normal-case tracking-normal"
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
  );
}
