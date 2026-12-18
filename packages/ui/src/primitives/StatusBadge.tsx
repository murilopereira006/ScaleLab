import { LOAD_TONE_COLOR, LOAD_TONE_TEXT_COLOR, type LoadTone } from "./load-tone";
import styles from "./StatusBadge.module.css";

interface StatusBadgeProps {
  readonly tone: LoadTone;
  /** The state in words. The color and the mark only repeat it. */
  readonly label: string;
  readonly className?: string;
}

/** Cells of a 6 × 6 mark per tone, so the state never rests on color alone. */
const MARK_CELLS: Readonly<Record<LoadTone, readonly string[]>> = {
  idle: ["......", ".####.", ".#..#.", ".#..#.", ".####.", "......"],
  ok: ["......", ".####.", ".####.", ".####.", ".####.", "......"],
  high: ["......", ".####.", ".####.", ".##...", ".##...", "......"],
  saturated: ["..##..", ".####.", "######", "######", ".####.", "..##.."],
  down: ["##..##", ".####.", "..##..", "..##..", ".####.", "##..##"],
};

function markCells(tone: LoadTone): readonly { readonly x: number; readonly y: number }[] {
  return MARK_CELLS[tone].flatMap((row, y) =>
    Array.from({ length: row.length }, (_, x) => x)
      .filter((x) => row.charAt(x) === "#")
      .map((x) => ({ x, y })),
  );
}

export function StatusBadge({ tone, label, className }: StatusBadgeProps) {
  return (
    <span
      className={[styles["badge"], className].filter(Boolean).join(" ")}
      style={{ color: LOAD_TONE_TEXT_COLOR[tone] }}
      data-tone={tone}
    >
      <svg
        className={styles["mark"]}
        viewBox="0 0 6 6"
        width={9}
        height={9}
        aria-hidden="true"
        focusable="false"
        shapeRendering="crispEdges"
      >
        {markCells(tone).map(({ x, y }) => (
          <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={LOAD_TONE_COLOR[tone]} />
        ))}
      </svg>
      {label}
    </span>
  );
}
