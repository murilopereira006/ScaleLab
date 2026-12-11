import { ValidationError, migrateProjectFile, type ValidationIssue } from "@scalelab/domain";
import type { ComponentRegistry } from "../component-registry";
import type { ProjectDraft } from "../project-draft";
import { PROJECT_FILE_LIMITS } from "./project-file-limits";
import { validateProjectDraft } from "./validate-project-draft";

function reject(code: string, message: string, cause?: unknown): ValidationError {
  const issues: ValidationIssue[] = [{ code, message, path: [] }];
  return new ValidationError(message, issues, cause === undefined ? undefined : { cause });
}

function checkLimit(count: number, maximum: number, what: string): void {
  if (count > maximum) {
    throw reject(
      "LIMIT_EXCEEDED",
      `The file has ${count} ${what}, more than the limit of ${maximum}.`,
    );
  }
}

/**
 * Turns the text of an imported file into a project. The text is untrusted: it is size
 * limited, parsed as data only, migrated, validated against the schema and the registered
 * components, and bounded in the number of nodes, connections and classes.
 *
 * @throws ValidationError describing why the file cannot be used.
 */
export function importProjectFile(text: string, registry: ComponentRegistry): ProjectDraft {
  if (text.length > PROJECT_FILE_LIMITS.maxFileCharacters) {
    throw reject(
      "FILE_TOO_LARGE",
      `The file is larger than the limit of ${PROJECT_FILE_LIMITS.maxFileCharacters / (1024 * 1024)} MB.`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw reject("NOT_JSON", "The file is not valid JSON.", error);
  }

  const projectFile = migrateProjectFile(parsed);
  const { scenario } = projectFile;
  checkLimit(scenario.architecture.nodes.length, PROJECT_FILE_LIMITS.maxNodes, "components");
  checkLimit(scenario.architecture.edges.length, PROJECT_FILE_LIMITS.maxEdges, "connections");
  checkLimit(
    scenario.requestClasses.length,
    PROJECT_FILE_LIMITS.maxRequestClasses,
    "request classes",
  );
  checkLimit(scenario.interventions.length, PROJECT_FILE_LIMITS.maxInterventions, "interventions");
  for (const requestClass of scenario.requestClasses) {
    checkLimit(
      requestClass.steps.length,
      PROJECT_FILE_LIMITS.maxStepsPerRequestClass,
      `steps in request class "${requestClass.name}"`,
    );
  }

  const draft: ProjectDraft = {
    name: projectFile.project.name,
    architecture: scenario.architecture,
    requestClasses: scenario.requestClasses,
    workload: scenario.workload,
    seed: scenario.seed,
    interventions: scenario.interventions,
    layout: projectFile.layout,
  };
  const issues = validateProjectDraft(draft, registry);
  if (issues.length > 0) {
    throw new ValidationError("The file describes a project that cannot be used.", issues);
  }
  return draft;
}
