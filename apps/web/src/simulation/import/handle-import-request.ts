import { importProjectFile } from "@scalelab/application";
import { ValidationError } from "@scalelab/domain";
import { componentRegistry } from "../../editor/component-registry";
import type { ImportFailure, ImportRequest, ImportResponse } from "./import-protocol";

function describeFailure(error: unknown): ImportFailure {
  if (error instanceof ValidationError) {
    return { kind: "validation", message: error.message, issues: error.issues };
  }
  return {
    kind: "unexpected",
    message: error instanceof Error ? error.message : String(error),
    issues: [],
  };
}

/**
 * What the worker does with a request: the very checks of `importProjectFile` (size, shape,
 * schema, limits, references), on the text of the file. It is the same function the page used to
 * call itself, so the limits and the messages are the same.
 */
export async function handleImportRequest(request: ImportRequest): Promise<ImportResponse> {
  try {
    const text = await request.file.text();
    return {
      type: "imported",
      requestId: request.requestId,
      draft: importProjectFile(text, componentRegistry),
    };
  } catch (error) {
    return { type: "error", requestId: request.requestId, failure: describeFailure(error) };
  }
}
