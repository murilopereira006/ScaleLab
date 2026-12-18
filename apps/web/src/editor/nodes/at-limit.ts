import type { NodeLive } from "./component-node.types";

/**
 * Whether a component is at its limit in the run: saturated, or turning requests away. Such a
 * card grows and takes a hit with every step; one that is down is past that.
 */
export function isAtLimit(live: NodeLive | undefined): boolean {
  return live !== undefined && !live.isDown && (live.status === "saturated" || live.rejected > 0);
}
