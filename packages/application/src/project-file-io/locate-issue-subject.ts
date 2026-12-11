import type { ValidationIssue } from "@scalelab/domain";
import type { ProjectDraft } from "../project-draft";

/** The part of the project an issue is about, so the interface can take the user to it. */
export type IssueSubject =
  | { readonly kind: "node"; readonly id: string }
  | { readonly kind: "edge"; readonly id: string }
  | { readonly kind: "request-class"; readonly id: string }
  | { readonly kind: "workload" };

/**
 * Resolves the path of an issue produced by `validateProjectDraft` to what it refers to.
 * Returns null for problems about the project as a whole, such as a missing request class.
 */
export function locateIssueSubject(
  draft: ProjectDraft,
  issue: ValidationIssue,
): IssueSubject | null {
  const [collection, index] = issue.path;
  if (collection === "workload") {
    return draft.workload === null ? null : { kind: "workload" };
  }
  if (typeof index !== "number") {
    return null;
  }
  if (collection === "nodes") {
    const node = draft.architecture.nodes[index];
    return node === undefined ? null : { kind: "node", id: node.id };
  }
  if (collection === "edges") {
    const edge = draft.architecture.edges[index];
    return edge === undefined ? null : { kind: "edge", id: edge.id };
  }
  if (collection === "requestClasses") {
    const requestClass = draft.requestClasses[index];
    return requestClass === undefined ? null : { kind: "request-class", id: requestClass.id };
  }
  return null;
}
