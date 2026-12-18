import styles from "./Metric.module.css";

export type MetricState = "neutral" | "good" | "bad";

interface MetricProps {
  readonly label: string;
  /** The figure, already formatted for the locale. */
  readonly value: string;
  readonly unit?: string;
  /** Whether the figure meets its target. Shown in color and always also in `note`. */
  readonly state?: MetricState;
  readonly note?: string;
  /** The figure that leads a row: drawn larger. */
  readonly isLead?: boolean;
  readonly className?: string;
}

/** A figure of a run: its label in the pixel mono, the number in the pixel face. */
export function Metric({
  label,
  value,
  unit,
  state = "neutral",
  note,
  isLead = false,
  className,
}: MetricProps) {
  return (
    <div
      className={[styles["metric"], isLead ? styles["lead"] : undefined, className]
        .filter(Boolean)
        .join(" ")}
    >
      <span className={styles["label"]}>{label}</span>
      <span className={styles["value"]} data-state={state}>
        {value}
        {unit === undefined ? null : <span className={styles["unit"]}>{unit}</span>}
      </span>
      {note === undefined ? null : <span className={styles["note"]}>{note}</span>}
    </div>
  );
}
