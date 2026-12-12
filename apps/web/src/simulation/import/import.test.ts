import {
  PROJECT_FILE_LIMITS,
  createEmptyProjectDraft,
  exportProjectFile,
  instantiateTemplate,
} from "@scalelab/application";
import { simpleMonolithTemplate } from "@scalelab/education";
import { ValidationError } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { componentRegistry } from "../../editor/component-registry";
import { handleImportRequest } from "./handle-import-request";
import { ImportCancelledError, ImportClient, type ImportWorkerLike } from "./import-client";
import type { ImportRequest, ImportResponse } from "./import-protocol";

const file = (text: string) => new Blob([text], { type: "application/json" });

class FakeWorker implements ImportWorkerLike {
  readonly sent: ImportRequest[] = [];
  terminated = false;
  private messageListeners: ((event: { data: ImportResponse }) => void)[] = [];
  private errorListeners: ((event: { message?: string }) => void)[] = [];
  postMessage(message: ImportRequest): void {
    this.sent.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  addEventListener(type: "message", listener: (event: { data: ImportResponse }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
  addEventListener(type: "message" | "error", listener: never): void {
    if (type === "message") {
      this.messageListeners.push(listener);
    } else {
      this.errorListeners.push(listener);
    }
  }
  reply(event: ImportResponse): void {
    this.messageListeners.forEach((listener) => {
      listener({ data: event });
    });
  }
  fail(message: string): void {
    this.errorListeners.forEach((listener) => {
      listener({ message });
    });
  }
}

describe("handling an import", () => {
  it("gives the project of a file that is fine", async () => {
    const draft = instantiateTemplate(simpleMonolithTemplate, "en");
    const text = exportProjectFile(draft, componentRegistry, new Date(0));
    const response = await handleImportRequest({ type: "import", requestId: 1, file: file(text) });
    expect(response.type).toBe("imported");
    expect(response.type === "imported" ? response.draft.name : null).toBe("Simple monolith");
  });

  it("gives the same reasons as the checks the page used to make", async () => {
    const response = await handleImportRequest({
      type: "import",
      requestId: 2,
      file: file('{"__proto__": {"x": 1}}'),
    });
    expect(response.type).toBe("error");
    if (response.type === "error") {
      expect(response.failure.kind).toBe("validation");
      expect(response.failure.issues[0]?.code).toBe("FORBIDDEN_KEY");
    }
  });

  it("refuses text that is not JSON and a file past the limit", async () => {
    const bad = await handleImportRequest({ type: "import", requestId: 3, file: file("{nope") });
    expect(bad.type === "error" && bad.failure.issues[0]?.code).toBe("NOT_JSON");
    const huge = await handleImportRequest({
      type: "import",
      requestId: 4,
      file: file(" ".repeat(PROJECT_FILE_LIMITS.maxFileCharacters + 1)),
    });
    expect(huge.type === "error" && huge.failure.issues[0]?.code).toBe("FILE_TOO_LARGE");
  });
});

describe("the import client", () => {
  it("sends the file to a worker of its own, and ends the worker when the answer comes", async () => {
    const worker = new FakeWorker();
    const draft = createEmptyProjectDraft("Back");
    const promise = new ImportClient(() => worker).import(file("{}"));
    worker.reply({ type: "imported", requestId: worker.sent[0]?.requestId ?? -1, draft });
    await expect(promise).resolves.toEqual(draft);
    expect(worker.terminated).toBe(true);
  });

  it("raises the validation error the page already knows how to show", async () => {
    const worker = new FakeWorker();
    const promise = new ImportClient(() => worker).import(file("{}"));
    worker.reply({
      type: "error",
      requestId: worker.sent[0]?.requestId ?? -1,
      failure: {
        kind: "validation",
        message: "No.",
        issues: [{ code: "TOO_COMPLEX", message: "Too many.", path: [], params: { maximum: 1 } }],
      },
    });
    const error: unknown = await promise.catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).issues[0]?.code).toBe("TOO_COMPLEX");
  });

  it("ends the worker at once when the import is cancelled, and changes nothing", async () => {
    const worker = new FakeWorker();
    const client = new ImportClient(() => worker);
    const promise = client.import(file("{}"));
    client.cancel();
    await expect(promise).rejects.toBeInstanceOf(ImportCancelledError);
    expect(worker.terminated).toBe(true);
  });

  it("ignores an answer to an import that is not the current one, and reports a failed worker", async () => {
    const worker = new FakeWorker();
    const promise = new ImportClient(() => worker).import(file("{}"));
    worker.reply({
      type: "imported",
      requestId: 999,
      draft: createEmptyProjectDraft("Stale"),
    });
    expect(worker.terminated).toBe(false);
    worker.fail("boom");
    await expect(promise).rejects.toThrow("boom");
    expect(worker.terminated).toBe(true);
  });
});
