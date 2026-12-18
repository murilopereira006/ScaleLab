/**
 * The state of a component under load, as the interface shows it. The first four follow the
 * utilization status of the simulation; `down` is a component taken down.
 */
export type LoadTone = "idle" | "ok" | "high" | "saturated" | "down";

export const LOAD_TONE_COLOR: Readonly<Record<LoadTone, string>> = {
  idle: "var(--sl-color-load-idle)",
  ok: "var(--sl-color-load-ok)",
  high: "var(--sl-color-load-busy)",
  saturated: "var(--sl-color-load-hot)",
  down: "var(--sl-color-load-down)",
};

/** Text that names a state is drawn in a color that reads on the surface, not in the fill. */
export const LOAD_TONE_TEXT_COLOR: Readonly<Record<LoadTone, string>> = {
  idle: "var(--sl-color-text-muted)",
  ok: "var(--sl-color-success)",
  high: "var(--sl-color-warning)",
  saturated: "var(--sl-color-danger)",
  down: "var(--sl-color-danger)",
};
