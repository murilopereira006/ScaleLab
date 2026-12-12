import { ValidationError, migrateProjectFile, type ValidationIssue } from "@scalelab/domain";
import type { ComponentRegistry } from "../component-registry";
import type { ProjectDraft } from "../project-draft";
import { PROJECT_FILE_LIMITS } from "./project-file-limits";
import { checkUntrustedJson } from "./untrusted-json";
import { validateProjectDraft } from "./validate-project-draft";

type Parameters = Readonly<Record<string, string | number>>;

function reject(
  code: string,
  message: string,
  params: Parameters = {},
  cause?: unknown,
): ValidationError {
  const issues: ValidationIssue[] = [{ code, message, path: [], params }];
  return new ValidationError(message, issues, cause === undefined ? undefined : { cause });
}

/** What a limit applies to, as a stable name that interfaces can translate. */
type LimitedItem = "nodes" | "edges" | "request-classes" | "interventions" | "steps";

function checkLimit(count: number, maximum: number, item: LimitedItem, context = ""): void {
  if (count > maximum) {
    const where = context === "" ? "" : ` in ${context}`;
    throw reject(
      "LIMIT_EXCEEDED",
      `The file has ${count} ${item}${where}, more than the limit of ${maximum}.`,
      { count, maximum, item, context },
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
    const megabytes = PROJECT_FILE_LIMITS.maxFileCharacters / (1024 * 1024);
    throw reject("FILE_TOO_LARGE", `The file is larger than the limit of ${megabytes} MB.`, {
      megabytes,
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw reject("NOT_JSON", "The file is not valid JSON.", {}, error);
  }

  checkUntrustedJson(parsed);
  const projectFile = migrateProjectFile(parsed);
  const { scenario } = projectFile;
  checkLimit(scenario.architecture.nodes.length, PROJECT_FILE_LIMITS.maxNodes, "nodes");
  checkLimit(scenario.architecture.edges.length, PROJECT_FILE_LIMITS.maxEdges, "edges");
  checkLimit(
    scenario.requestClasses.length,
    PROJECT_FILE_LIMITS.maxRequestClasses,
    "request-classes",
  );
  checkLimit(scenario.interventions.length, PROJECT_FILE_LIMITS.maxInterventions, "interventions");
  for (const requestClass of scenario.requestClasses) {
    checkLimit(
      requestClass.steps.length,
      PROJECT_FILE_LIMITS.maxStepsPerRequestClass,
      "steps",
      `request class "${requestClass.name}"`,
    );
  }

  for (const saved of projectFile.scenarios) {
    const where = `scenario "${saved.name}"`;
    checkLimit(
      saved.project.architecture.nodes.length,
      PROJECT_FILE_LIMITS.maxNodes,
      "nodes",
      where,
    );
    checkLimit(
      saved.project.architecture.edges.length,
      PROJECT_FILE_LIMITS.maxEdges,
      "edges",
      where,
    );
    checkLimit(
      saved.project.requestClasses.length,
      PROJECT_FILE_LIMITS.maxRequestClasses,
      "request-classes",
      where,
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
    scenarios: projectFile.scenarios,
    slos: projectFile.slos,
    costSettings: projectFile.costSettings,
  };
  const issues = validateProjectDraft(draft, registry);
  if (issues.length > 0) {
    throw new ValidationError("The file describes a project that cannot be used.", issues);
  }
  return draft;
}
