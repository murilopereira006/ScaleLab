import type { CSSProperties } from "react";
import { LOAD_TONE_COLOR, type LoadTone } from "./load-tone";
import styles from "./LoadMeter.module.css";

interface LoadMeterProps {
  /** Share of capacity in use: 0 is idle, 1 is full. Values above 1 fill every cell. */
  readonly value: number;
  readonly tone: LoadTone;
  /** Names the meter for assistive technology, for example "CPU 72%". */
  readonly label: string;
  /** How many cells the bar is made of. */
  readonly cells?: number;
  readonly className?: string;
}

type CellFill = "true" | "partial" | "false";

function fillOfCell(index: number, filledCells: number): CellFill {
  if (index < Math.floor(filledCells)) {
    return "true";
  }
  return index < filledCells ? "partial" : "false";
}

/**
 * A load meter made of pixel cells. It fills cell by cell, and the cell where the load stops is
 * dithered, so the reading stays honest to one cell without pretending to be continuous.
 */
export function LoadMeter({ value, tone, label, cells = 10, className }: LoadMeterProps) {
  const clamped = Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), 1);
  const filledCells = clamped * cells;

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
      className={[styles["meter"], className].filter(Boolean).join(" ")}
      style={{ "--cells": cells, "--fill": LOAD_TONE_COLOR[tone] } as CSSProperties}
    >
      {Array.from({ length: cells }, (_, index) => (
        <span key={index} className={styles["cell"]} data-filled={fillOfCell(index, filledCells)} />
      ))}
    </div>
  );
}
