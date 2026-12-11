import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { THEME_STORAGE_KEY } from "./theme.constants";
import { useTheme } from "./useTheme";

/** Minimal controllable stand-in for window.matchMedia, which jsdom does not implement. */
class FakeColorSchemeQuery {
  matches: boolean;
  private readonly listeners = new Set<() => void>();

  constructor(matches: boolean) {
    this.matches = matches;
  }

  addEventListener(_type: "change", listener: () => void) {
    this.listeners.add(listener);
  }

  removeEventListener(_type: "change", listener: () => void) {
    this.listeners.delete(listener);
  }

  changeTo(matches: boolean) {
    this.matches = matches;
    this.listeners.forEach((listener) => {
      listener();
    });
  }
}

let query: FakeColorSchemeQuery;

beforeEach(() => {
  query = new FakeColorSchemeQuery(false);
  window.localStorage.clear();
  delete document.documentElement.dataset["theme"];
  window.matchMedia = (() => query) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  window.localStorage.clear();
});

describe("useTheme", () => {
  it("applies the system theme by default", () => {
    query.matches = true;

    const { result } = renderHook(() => useTheme());

    expect(result.current.preference).toBe("system");
    expect(result.current.resolvedTheme).toBe("dark");
    expect(document.documentElement.dataset["theme"]).toBe("dark");
  });

  it("restores the persisted preference", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");

    const { result } = renderHook(() => useTheme());

    expect(result.current.resolvedTheme).toBe("dark");
  });

  it("persists and applies a new preference", () => {
    const { result } = renderHook(() => useTheme());

    act(() => {
      result.current.setPreference("dark");
    });

    expect(document.documentElement.dataset["theme"]).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("follows operating system changes while the preference is system", () => {
    const { result } = renderHook(() => useTheme());

    act(() => {
      query.changeTo(true);
    });

    expect(result.current.resolvedTheme).toBe("dark");
  });

  it("does not follow operating system changes after an explicit choice", () => {
    const { result } = renderHook(() => useTheme());

    act(() => {
      result.current.setPreference("light");
    });
    act(() => {
      query.changeTo(true);
    });

    expect(result.current.resolvedTheme).toBe("light");
  });
});
