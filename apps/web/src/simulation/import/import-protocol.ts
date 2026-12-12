import type { ProjectDraft } from "@scalelab/application";
import type { ValidationIssue } from "@scalelab/domain";

/** Asks the worker to read, check and turn a project file into a project. */
export interface ImportRequest {
  readonly type: "import";
  readonly requestId: number;
  /** The file itself: the worker reads it, so reading and checking never run on the page. */
  readonly file: Blob;
}

/** Why an import failed, in a form that can cross the worker boundary. */
export interface ImportFailure {
  readonly kind: "validation" | "unexpected";
  readonly message: string;
  /** For validation failures: every problem found, with the values their messages cite. */
  readonly issues: readonly ValidationIssue[];
}

export type ImportResponse =
  | { readonly type: "imported"; readonly requestId: number; readonly draft: ProjectDraft }
  | { readonly type: "error"; readonly requestId: number; readonly failure: ImportFailure };
