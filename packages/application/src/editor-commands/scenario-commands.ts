import {
  MAX_SAVED_SCENARIOS,
  type CostSettings,
  type ProjectSnapshot,
  type SavedScenario,
  type SloSpec,
} from "@scalelab/domain";
import type { ProjectDraft } from "../project-draft";
import type { EditorCommand } from "./editor-command";

/** What a copy of the project keeps: everything edited, and none of what the project keeps about copies. */
export function snapshotOfDraft(draft: ProjectDraft): ProjectSnapshot {
  return {
    name: draft.name,
    architecture: draft.architecture,
    requestClasses: draft.requestClasses,
    workload: draft.workload,
    seed: draft.seed,
    interventions: draft.interventions,
    layout: draft.layout,
  };
}

/**
 * The project a copy opens as. The copy replaces what is edited; the scenarios, the objectives
 * and the cost settings stay those of the project, so that opening a copy loses none of them.
 */
export function draftOfSnapshot(snapshot: ProjectSnapshot, current: ProjectDraft): ProjectDraft {
  return {
    ...snapshot,
    scenarios: current.scenarios,
    slos: current.slos,
    costSettings: current.costSettings,
  };
}

/** Keeps a copy of the project as a scenario. Does nothing when the project keeps as many as it may. */
export function createSaveScenarioCommand(scenario: SavedScenario): EditorCommand {
  return {
    label: `Save scenario ${scenario.name}`,
    apply: (draft) =>
      draft.scenarios.length >= MAX_SAVED_SCENARIOS
        ? draft
        : { ...draft, scenarios: [...draft.scenarios, scenario] },
  };
}

export function createRenameScenarioCommand(id: string, name: string): EditorCommand {
  return {
    label: `Rename scenario ${name}`,
    apply: (draft) => ({
      ...draft,
      scenarios: draft.scenarios.map((entry) => (entry.id === id ? { ...entry, name } : entry)),
    }),
  };
}

export function createRemoveScenarioCommand(id: string): EditorCommand {
  return {
    label: "Delete scenario",
    apply: (draft) => ({
      ...draft,
      scenarios: draft.scenarios.filter((entry) => entry.id !== id),
    }),
  };
}

/** Sets the objectives runs are evaluated against. */
export function createSetSlosCommand(slos: readonly SloSpec[]): EditorCommand {
  return {
    label: "Set objectives",
    coalesceKey: "set-slos",
    apply: (draft) => ({ ...draft, slos }),
  };
}

/** Sets the price list and assumptions of the cost estimate; null goes back to the defaults. */
export function createSetCostSettingsCommand(settings: CostSettings | null): EditorCommand {
  return {
    label: "Set cost settings",
    coalesceKey: "set-cost-settings",
    apply: (draft) => ({ ...draft, costSettings: settings }),
  };
}
