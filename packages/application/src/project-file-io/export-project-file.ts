import {
  CURRENT_SCHEMA_VERSION,
  ValidationError,
  parseProjectFile,
  type ProjectFile,
} from "@scalelab/domain";
import type { ComponentRegistry } from "../component-registry";
import type { ProjectDraft } from "../project-draft";
import { validateProjectDraft } from "./validate-project-draft";

/**
 * Builds the project file for a draft.
 *
 * @throws ValidationError listing what is missing or wrong, when the project is not complete.
 */
export function createProjectFile(
  draft: ProjectDraft,
  registry: ComponentRegistry,
  savedAt: Date,
): ProjectFile {
  const issues = validateProjectDraft(draft, registry);
  if (issues.length > 0) {
    throw new ValidationError(
      "The project is not complete enough to export. Fix the listed problems and try again.",
      issues,
    );
  }
  return parseProjectFile({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    project: { name: draft.name, savedAt: savedAt.toISOString() },
    scenario: {
      architecture: draft.architecture,
      requestClasses: draft.requestClasses,
      workload: draft.workload,
      seed: draft.seed,
      interventions: draft.interventions,
    },
    layout: draft.layout,
    scenarios: draft.scenarios,
    slos: draft.slos,
    costSettings: draft.costSettings,
  });
}

/** Serializes the project as the JSON text users save to a file. */
export function exportProjectFile(
  draft: ProjectDraft,
  registry: ComponentRegistry,
  savedAt: Date,
): string {
  return `${JSON.stringify(createProjectFile(draft, registry, savedAt), null, 2)}\n`;
}
