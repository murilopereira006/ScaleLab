import { useEffect, useRef, type RefObject } from "react";

/** The shortest time between two hits, so that a fast run does not make a card tremble. */
export const MIN_HIT_INTERVAL_MS = 450;

/** A jolt of a few pixels, a frame at a time, like a sprite taking a hit. */
const SHAKE: Keyframe[] = [
  { translate: "0 0", easing: "steps(1, end)" },
  { translate: "-3px 0", easing: "steps(1, end)" },
  { translate: "3px 1px", easing: "steps(1, end)" },
  { translate: "-2px -1px", easing: "steps(1, end)" },
  { translate: "0 0" },
];

/** A red flash that blinks off in frames. */
const FLASH: Keyframe[] = [
  { opacity: 0.35, easing: "steps(1, end)" },
  { opacity: 0, easing: "steps(1, end)" },
  { opacity: 0.2, easing: "steps(1, end)" },
  { opacity: 0 },
];

/**
 * Plays a hit on a card each time `hitKey` changes to a new value: the card jolts and a red flash
 * blinks over it. A null key means the card is not taking damage. Hits closer together than
 * {@link MIN_HIT_INTERVAL_MS} are skipped, and none play when motion is reduced.
 */
export function useDamageHit(
  card: RefObject<HTMLElement | null>,
  flash: RefObject<HTMLElement | null>,
  hitKey: number | null,
  isMotionReduced: boolean,
): void {
  const lastHitAt = useRef(Number.NEGATIVE_INFINITY);

  useEffect(() => {
    if (hitKey === null || isMotionReduced) {
      return;
    }
    const now = performance.now();
    if (now - lastHitAt.current < MIN_HIT_INTERVAL_MS) {
      return;
    }
    lastHitAt.current = now;
    // Browsers without the Web Animations API, and test environments, simply skip the hit.
    if (typeof card.current?.animate === "function") {
      card.current.animate(SHAKE, { duration: 240 });
    }
    if (typeof flash.current?.animate === "function") {
      flash.current.animate(FLASH, { duration: 320 });
    }
  }, [card, flash, hitKey, isMotionReduced]);
}
