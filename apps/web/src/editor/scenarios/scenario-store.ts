import { projectDraftSchema, type ProjectDraft } from "@scalelab/application";
import { create } from "zustand";

/** A copy of a project kept to be opened or compared later. */
export interface SavedScenario {
  readonly id: string;
  readonly name: string;
  readonly draft: ProjectDraft;
}

const STORAGE_KEY = "scalelab.scenarios.v1";

/** Scenarios kept at most: a browser has little room for drafts, and a list this long is not read. */
export const MAX_SCENARIOS = 20;

function readStored(): readonly SavedScenario[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.flatMap((entry: unknown): SavedScenario[] => {
      if (typeof entry !== "object" || entry === null) {
        return [];
      }
      const record = entry as Record<string, unknown>;
      const draft = projectDraftSchema.safeParse(record["draft"]);
      return typeof record["id"] === "string" && typeof record["name"] === "string" && draft.success
        ? [{ id: record["id"], name: record["name"], draft: draft.data }]
        : [];
    });
  } catch {
    return [];
  }
}

function writeStored(scenarios: readonly SavedScenario[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scenarios));
  } catch {
    // Without room or without storage the scenarios live until the page closes.
  }
}

interface ScenarioState {
  readonly scenarios: readonly SavedScenario[];
  /** Keeps a copy of a project under a name. Returns it, or null when the list is full. */
  readonly add: (name: string, draft: ProjectDraft) => SavedScenario | null;
  readonly rename: (id: string, name: string) => void;
  readonly remove: (id: string) => void;
}

let counter = 0;

/** Saved scenarios of this browser, kept apart from the project: they are not part of the file. */
export const useScenarioStore = create<ScenarioState>()((set, get) => ({
  scenarios: readStored(),
  add: (name, draft) => {
    if (get().scenarios.length >= MAX_SCENARIOS) {
      return null;
    }
    counter += 1;
    const scenario: SavedScenario = {
      id: `scenario-${String(Date.now())}-${String(counter)}`,
      name,
      draft,
    };
    const scenarios = [...get().scenarios, scenario];
    writeStored(scenarios);
    set({ scenarios });
    return scenario;
  },
  rename: (id, name) => {
    const scenarios = get().scenarios.map((entry) =>
      entry.id === id ? { ...entry, name } : entry,
    );
    writeStored(scenarios);
    set({ scenarios });
  },
  remove: (id) => {
    const scenarios = get().scenarios.filter((entry) => entry.id !== id);
    writeStored(scenarios);
    set({ scenarios });
  },
}));

/** A name for a copy that no other scenario has. */
export function uniqueScenarioName(base: string, scenarios: readonly SavedScenario[]): string {
  const names = new Set(scenarios.map((entry) => entry.name));
  if (!names.has(base)) {
    return base;
  }
  for (let n = 2; ; n += 1) {
    const candidate = `${base} (${String(n)})`;
    if (!names.has(candidate)) {
      return candidate;
    }
  }
}
