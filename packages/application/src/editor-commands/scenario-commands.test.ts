import { MAX_SAVED_SCENARIOS, type SavedScenario } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft } from "../project-draft";
import {
  createRemoveScenarioCommand,
  createRenameScenarioCommand,
  createSaveScenarioCommand,
  createSetCostSettingsCommand,
  createSetSlosCommand,
  draftOfSnapshot,
  snapshotOfDraft,
} from "./scenario-commands";

const draft = createEmptyProjectDraft("Shop");
const scenario = (id: string): SavedScenario => ({
  id,
  name: `Copy ${id}`,
  project: snapshotOfDraft(draft),
});

describe("scenario commands", () => {
  it("keeps, renames and deletes copies without touching the rest of the project", () => {
    const saved = createSaveScenarioCommand(scenario("a")).apply(draft);
    expect(saved.scenarios.map((entry) => entry.id)).toEqual(["a"]);

    const renamed = createRenameScenarioCommand("a", "Baseline").apply(saved);
    expect(renamed.scenarios[0]?.name).toBe("Baseline");
    expect(renamed.architecture).toBe(draft.architecture);

    expect(createRemoveScenarioCommand("a").apply(renamed).scenarios).toEqual([]);
  });

  it("does not keep more copies than a project file may hold", () => {
    let full = draft;
    for (let n = 0; n < MAX_SAVED_SCENARIOS; n += 1) {
      full = createSaveScenarioCommand(scenario(String(n))).apply(full);
    }
    expect(createSaveScenarioCommand(scenario("extra")).apply(full)).toBe(full);
  });

  it("sets the objectives and the cost settings", () => {
    const slos = [
      { kind: "objective", id: "p95", name: "p95", metric: "latency-p95-ms", target: 200 },
    ] as const;
    expect(createSetSlosCommand(slos).apply(draft).slos).toEqual(slos);
    expect(createSetCostSettingsCommand(null).apply(draft).costSettings).toBeNull();
  });

  it("opens a copy while the project keeps its scenarios, objectives and cost settings", () => {
    const current = createSaveScenarioCommand(scenario("a")).apply(draft);
    const other = { ...snapshotOfDraft(draft), name: "Other", seed: 7 };

    const opened = draftOfSnapshot(other, current);

    expect(opened.name).toBe("Other");
    expect(opened.seed).toBe(7);
    expect(opened.scenarios).toBe(current.scenarios);
    expect(opened.slos).toBe(current.slos);
  });
});
