import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MIN_HIT_INTERVAL_MS, useDamageHit } from "./use-damage-hit";

function elementWithAnimate() {
  const animate = vi.fn();
  return { ref: { current: { animate } as unknown as HTMLElement }, animate };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("damage hits", () => {
  it("jolt the card and flash it when a new step brings damage", () => {
    const card = elementWithAnimate();
    const flash = elementWithAnimate();
    renderHook(() => {
      useDamageHit(card.ref, flash.ref, 3, false);
    });

    expect(card.animate).toHaveBeenCalledTimes(1);
    expect(flash.animate).toHaveBeenCalledTimes(1);
  });

  it("play none while the card takes no damage, or when motion is reduced", () => {
    const card = elementWithAnimate();
    const flash = elementWithAnimate();
    renderHook(() => {
      useDamageHit(card.ref, flash.ref, null, false);
      useDamageHit(card.ref, flash.ref, 3, true);
    });

    expect(card.animate).not.toHaveBeenCalled();
  });

  it("skip a hit that comes too soon after the last", () => {
    vi.useFakeTimers();
    const card = elementWithAnimate();
    const flash = elementWithAnimate();
    const { rerender } = renderHook(
      ({ step }: { step: number }) => {
        useDamageHit(card.ref, flash.ref, step, false);
      },
      { initialProps: { step: 1 } },
    );
    rerender({ step: 2 });
    expect(card.animate).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(MIN_HIT_INTERVAL_MS);
    rerender({ step: 3 });
    expect(card.animate).toHaveBeenCalledTimes(2);
  });
});
