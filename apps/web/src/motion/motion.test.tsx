import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MOTION_STORAGE_KEY,
  applyMotionPreference,
  isMotionPreference,
  readMotionPreference,
  resolveReducedMotion,
  writeMotionPreference,
} from "./motion-preference";
import { MotionToggle, MotionToggleContainer } from "./MotionToggle";
import { useMotionStore, usePrefersReducedMotion } from "./use-motion";

function stubSystemPreference(reduced: boolean) {
  const listeners = new Set<() => void>();
  let current = reduced;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduce") ? current : false,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  return (next: boolean) => {
    current = next;
    listeners.forEach((listener) => {
      listener();
    });
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  useMotionStore.setState({ preference: "system" });
  delete document.documentElement.dataset["motion"];
});

describe("the choice about motion", () => {
  it("is the system's unless the user chose, and what the user chose wins", () => {
    expect(resolveReducedMotion("system", true)).toBe(true);
    expect(resolveReducedMotion("system", false)).toBe(false);
    expect(resolveReducedMotion("reduce", false)).toBe(true);
    expect(resolveReducedMotion("allow", true)).toBe(false);
  });

  it("is kept in the browser, and ignores what it does not know", () => {
    expect(readMotionPreference()).toBe("system");
    expect(writeMotionPreference("reduce")).toBe(true);
    expect(readMotionPreference()).toBe("reduce");
    window.localStorage.setItem(MOTION_STORAGE_KEY, "sideways");
    expect(readMotionPreference()).toBe("system");
    expect(isMotionPreference("allow")).toBe(true);
    expect(isMotionPreference("fast")).toBe(false);
  });

  it("falls back to the system when the storage cannot be used", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    expect(readMotionPreference(broken)).toBe("system");
    expect(writeMotionPreference("reduce", broken)).toBe(false);
  });

  it("tells the style sheet through an attribute of the root element", () => {
    applyMotionPreference("reduce");
    expect(document.documentElement.dataset["motion"]).toBe("reduce");
  });
});

describe("usePrefersReducedMotion", () => {
  it("follows the system while the user has not chosen, including when it changes", () => {
    const setSystem = stubSystemPreference(false);
    const { result } = renderHook(() => usePrefersReducedMotion());
    expect(result.current).toBe(false);
    act(() => {
      setSystem(true);
    });
    expect(result.current).toBe(true);
  });

  it("obeys the user's choice over the system's", () => {
    stubSystemPreference(true);
    const { result } = renderHook(() => usePrefersReducedMotion());
    expect(result.current).toBe(true);
    act(() => {
      useMotionStore.getState().setPreference("allow");
    });
    expect(result.current).toBe(false);
    expect(window.localStorage.getItem(MOTION_STORAGE_KEY)).toBe("allow");
    expect(document.documentElement.dataset["motion"]).toBe("allow");
  });
});

describe("motion toggle", () => {
  it("offers the three choices and reports the one picked", () => {
    const onChange = vi.fn();
    render(<MotionToggle preference="system" onPreferenceChange={onChange} />);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "System",
      "Reduced",
      "Full",
    ]);
    fireEvent.change(screen.getByRole("combobox", { name: "Motion" }), {
      target: { value: "reduce" },
    });
    expect(onChange).toHaveBeenCalledWith("reduce");
  });

  it("is wired to the store", () => {
    render(<MotionToggleContainer />);
    fireEvent.change(screen.getByRole("combobox", { name: "Motion" }), {
      target: { value: "reduce" },
    });
    expect(useMotionStore.getState().preference).toBe("reduce");
  });
});
