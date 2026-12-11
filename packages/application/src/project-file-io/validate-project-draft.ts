import { workloadSchema, type ValidationIssue } from "@scalelab/domain";
import type { ComponentRegistry } from "../component-registry";
import { validateArchitectureGraph, validateRequestClassPaths } from "../graph-validation";
import type { ProjectDraft } from "../project-draft";

function readCustomIssueReason(issue: object): string | undefined {
  const params = "params" in issue ? issue.params : undefined;
  if (typeof params === "object" && params !== null && "code" in params) {
    return typeof params.code === "string" ? params.code : undefined;
  }
  return undefined;
}

/** Rules that relate several fields of a workload, such as a spike ending before the workload. */
export function validateWorkloadDraft(
  workload: NonNullable<ProjectDraft["workload"]>,
): ValidationIssue[] {
  const result = workloadSchema.safeParse(workload);
  if (result.success) {
    return [];
  }
  return result.error.issues.map((issue) => ({
    code: "INVALID_WORKLOAD",
    message: issue.message,
    path: ["workload", ...issue.path.filter((segment) => typeof segment !== "symbol")],
    params: { reason: readCustomIssueReason(issue) ?? "other", detail: issue.message },
  }));
}

/**
 * Everything that must hold before a project can be exported or simulated, beyond what a
 * draft allows while it is being edited: a complete workload, request classes with paths,
 * and an architecture that is structurally sound. Never throws; every problem is returned.
 */
export function validateProjectDraft(
  draft: ProjectDraft,
  registry: ComponentRegistry,
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [...validateArchitectureGraph(draft.architecture, registry)];

  if (draft.requestClasses.length === 0) {
    issues.push({
      code: "NO_REQUEST_CLASS",
      message: "Add at least one request class describing the path of a request.",
      path: ["requestClasses"],
    });
  }
  draft.requestClasses.forEach((requestClass, index) => {
    if (requestClass.steps.length === 0) {
      issues.push({
        code: "EMPTY_REQUEST_CLASS",
        message: `Request class "${requestClass.name}" has no steps.`,
        path: ["requestClasses", index, "steps"],
        params: { class: requestClass.name },
      });
    }
  });

  const completeClasses = draft.requestClasses.filter(
    (requestClass) => requestClass.steps.length > 0,
  );
  issues.push(...validateRequestClassPaths(draft.architecture, completeClasses, registry));

  if (draft.workload === null) {
    issues.push({
      code: "NO_WORKLOAD",
      message: "Create a workload to describe the traffic that reaches the architecture.",
      path: ["workload"],
    });
    return issues;
  }

  issues.push(...validateWorkloadDraft(draft.workload));
  const classIds = new Set<string>(draft.requestClasses.map((requestClass) => requestClass.id));
  draft.workload.classMix.forEach((share, index) => {
    if (!classIds.has(share.requestClassId)) {
      issues.push({
        code: "UNKNOWN_REQUEST_CLASS_IN_MIX",
        message: `The workload mixes the unknown request class "${share.requestClassId}".`,
        path: ["workload", "classMix", index, "requestClassId"],
        params: { id: share.requestClassId },
      });
    }
  });
  return issues;
}
