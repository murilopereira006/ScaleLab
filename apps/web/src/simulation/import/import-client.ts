import type { ProjectDraft } from "@scalelab/application";
import { ValidationError } from "@scalelab/domain";
import { handleImportRequest } from "./handle-import-request";
import type { ImportRequest, ImportResponse } from "./import-protocol";

/** The few members of a worker the client uses, so that a test can stand in for it. */
export interface ImportWorkerLike {
  postMessage(message: ImportRequest): void;
  terminate(): void;
  addEventListener(type: "message", listener: (event: { data: ImportResponse }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
}

/** The import was cancelled by the user: nothing was changed. */
export class ImportCancelledError extends Error {}

/**
 * Imports a project file in a worker of its own, which ends when it is done, so that checking a
 * large file never blocks the page and nothing is left running. `cancel` ends an import that is
 * still going. Where there are no workers (a test environment) the same function runs on the page.
 */
export class ImportClient {
  private current: { worker: ImportWorkerLike; reject: (error: Error) => void } | null = null;
  private nextId = 1;

  constructor(private readonly createWorker: (() => ImportWorkerLike) | null) {}

  import(file: Blob): Promise<ProjectDraft> {
    this.cancel();
    const requestId = this.nextId;
    this.nextId += 1;
    if (this.createWorker === null) {
      return handleImportRequest({ type: "import", requestId, file }).then(settle);
    }
    const worker = this.createWorker();
    return new Promise<ProjectDraft>((resolve, reject) => {
      this.current = { worker, reject };
      const finish = () => {
        worker.terminate();
        if (this.current?.worker === worker) {
          this.current = null;
        }
      };
      worker.addEventListener("message", (event) => {
        if (event.data.requestId !== requestId) {
          return;
        }
        finish();
        try {
          resolve(settle(event.data));
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
      worker.addEventListener("error", (event) => {
        finish();
        reject(new Error(event.message ?? "The import worker failed."));
      });
      worker.postMessage({ type: "import", requestId, file });
    });
  }

  /** Ends the import that is going, if any: its promise is rejected and the worker is ended. */
  cancel(): void {
    const running = this.current;
    this.current = null;
    if (running !== null) {
      running.worker.terminate();
      running.reject(new ImportCancelledError("The import was cancelled."));
    }
  }
}

/** The project of a reply, or the error it describes, as the error the page already handles. */
function settle(response: ImportResponse): ProjectDraft {
  if (response.type === "imported") {
    return response.draft;
  }
  if (response.failure.kind === "validation") {
    throw new ValidationError(response.failure.message, response.failure.issues);
  }
  throw new Error(response.failure.message);
}

/** The client the application uses. Vite bundles the worker file referenced by the URL. */
export function createImportClient(): ImportClient {
  return new ImportClient(
    typeof Worker === "undefined"
      ? null
      : () => new Worker(new URL("./import.worker.ts", import.meta.url), { type: "module" }),
  );
}
