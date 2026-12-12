/**
 * The cost models, by the names that the components of the catalog bind to. `none` is for what
 * costs nothing of its own, such as the clients of the load.
 */
export const COST_MODEL_NAMES = [
  "compute",
  "storage",
  "network",
  "queue",
  "on-premise",
  "none",
] as const;
export type CostModelName = (typeof COST_MODEL_NAMES)[number];
