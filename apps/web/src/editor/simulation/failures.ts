import type { AcceptedIntervention } from "../../simulation";

/** One stretch during which a node was down. */
export interface Outage {
  readonly nodeId: string;
  readonly downFromMs: number;
  /** When the node came back, or null while it is still down. */
  readonly upAtMs: number | null;
}

/**
 * The outages of the run, from the failures and recoveries the run accepted, in the order they
 * began. Each takes effect at the start of the step after it was sent, which is the time the run
 * itself records for it.
 */
export function buildOutages(accepted: readonly AcceptedIntervention[]): readonly Outage[] {
  const outages: { nodeId: string; downFromMs: number; upAtMs: number | null }[] = [];
  const ordered = [...accepted].sort((a, b) => a.effectiveFromMs - b.effectiveFromMs);
  for (const entry of ordered) {
    const action = entry.intervention?.action;
    if (action === undefined) {
      continue;
    }
    const open = outages.find(
      (outage) => outage.nodeId === action.nodeId && outage.upAtMs === null,
    );
    if (action.kind === "fail-node") {
      if (open === undefined) {
        outages.push({ nodeId: action.nodeId, downFromMs: entry.effectiveFromMs, upAtMs: null });
      }
    } else if (action.kind === "recover-node" && open !== undefined) {
      open.upAtMs = entry.effectiveFromMs;
    }
  }
  return outages;
}

/**
 * The nodes down at a moment of the run. A failure saved in the project for later is not down
 * yet, and a node that came back is up again.
 */
export function nodesDownAt(outages: readonly Outage[], timeMs: number): readonly string[] {
  return outages
    .filter(
      (outage) => outage.downFromMs <= timeMs && (outage.upAtMs === null || outage.upAtMs > timeMs),
    )
    .map((outage) => outage.nodeId);
}
