import { describe, expect, it } from "vitest";
import { THEME_STORAGE_KEY } from "./theme.constants";
import { readThemePreference, writeThemePreference } from "./theme-storage";

function createMemoryStorage(initialEntries: Record<string, string> = {}): Storage {
  const entries = new Map(Object.entries(initialEntries));
  return {
    get length() {
      return entries.size;
    },
    clear: () => {
      entries.clear();
    },
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => {
      entries.delete(key);
    },
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
}

const unavailableStorage: Storage = {
  length: 0,
  clear: () => undefined,
  getItem: () => {
    throw new DOMException("Storage is blocked", "SecurityError");
  },
  key: () => null,
  removeItem: () => undefined,
  setItem: () => {
    throw new DOMException("Storage is blocked", "SecurityError");
  },
};

describe("theme storage", () => {
  it("returns the default preference when nothing was stored", () => {
    expect(readThemePreference(createMemoryStorage())).toBe("system");
  });

  it("round-trips a written preference", () => {
    const storage = createMemoryStorage();

    expect(writeThemePreference("dark", storage)).toBe(true);

    expect(readThemePreference(storage)).toBe("dark");
  });

  it("ignores a corrupted stored value", () => {
    const storage = createMemoryStorage({ [THEME_STORAGE_KEY]: "{broken" });

    expect(readThemePreference(storage)).toBe("system");
  });

  it("falls back to the default when storage is unavailable", () => {
    expect(readThemePreference(unavailableStorage)).toBe("system");
    expect(writeThemePreference("light", unavailableStorage)).toBe(false);
  });
});
