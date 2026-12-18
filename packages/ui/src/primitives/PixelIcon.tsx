import { PIXEL_ICON_GRID_SIZE, PIXEL_ICONS, type PixelIconName } from "../icons/pixel-icons";

interface PixelIconProps {
  readonly name: PixelIconName;
  /** Size in CSS pixels. Multiples of 12 keep every cell on whole pixels. */
  readonly size?: number;
  /** Text for assistive technology. Without it the icon is decorative and hidden. */
  readonly label?: string;
  readonly className?: string;
}

interface CellRun {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly tone: "ink" | "signal";
}

/** Joins neighbouring cells of the same tone in a row into one rectangle: fewer SVG nodes. */
function toRuns(rows: readonly string[]): readonly CellRun[] {
  const runs: CellRun[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const cell = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === cell) {
        end += 1;
      }
      if (cell === "#" || cell === "s") {
        runs.push({ x, y, width: end - x, tone: cell === "#" ? "ink" : "signal" });
      }
      x = end;
    }
  });
  return runs;
}

const RUNS_BY_ICON = new Map<PixelIconName, readonly CellRun[]>();

function runsOf(name: PixelIconName): readonly CellRun[] {
  const cached = RUNS_BY_ICON.get(name);
  if (cached !== undefined) {
    return cached;
  }
  const runs = toRuns(PIXEL_ICONS[name]);
  RUNS_BY_ICON.set(name, runs);
  return runs;
}

/**
 * A pixel icon. Ink takes the current text color; the signal takes `--sl-icon-signal`, the accent
 * by default, so the part that acts can turn to a load color on a busy component.
 */
export function PixelIcon({ name, size = 24, label, className }: PixelIconProps) {
  return (
    <svg
      viewBox={`0 0 ${PIXEL_ICON_GRID_SIZE} ${PIXEL_ICON_GRID_SIZE}`}
      width={size}
      height={size}
      className={className}
      role={label === undefined ? undefined : "img"}
      aria-label={label}
      aria-hidden={label === undefined ? true : undefined}
      focusable="false"
      shapeRendering="crispEdges"
    >
      {runsOf(name).map((run) => (
        <rect
          key={`${run.x}-${run.y}`}
          x={run.x}
          y={run.y}
          width={run.width}
          height={1}
          fill={
            run.tone === "ink" ? "currentColor" : "var(--sl-icon-signal, var(--sl-color-accent))"
          }
        />
      ))}
    </svg>
  );
}
