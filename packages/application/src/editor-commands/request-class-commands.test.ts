import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft, type ProjectDraft } from "../project-draft";
import {
  createAddRequestClassCommand,
  createAddRequestStepCommand,
  createMoveRequestStepCommand,
  createRemoveRequestStepCommand,
  createUpdateRequestClassCommand,
  createUpdateRequestStepCommand,
} from "./request-class-commands";

function createDraftWithSteps(): ProjectDraft {
  let draft = createAddRequestClassCommand().apply(createEmptyProjectDraft());
  for (const nodeId of ["api", "cache", "db"]) {
    draft = createAddRequestStepCommand("request-class-1", nodeId).apply(draft);
  }
  return draft;
}

const stepNodes = (draft: ProjectDraft) =>
  draft.requestClasses[0]?.steps.map((step) => step.nodeId);

describe("request class commands", () => {
  it("adds classes with unique ids and names and a default timeout", () => {
    const command = createAddRequestClassCommand();

    const draft = command.apply(command.apply(createEmptyProjectDraft()));

    expect(draft.requestClasses.map((requestClass) => requestClass.id)).toEqual([
      "request-class-1",
      "request-class-2",
    ]);
    expect(draft.requestClasses.map((requestClass) => requestClass.name)).toEqual([
      "Request class 1",
      "Request class 2",
    ]);
    expect(draft.requestClasses[0]?.clientTimeoutMs).toBe(2000);
    expect(draft.requestClasses[0]?.steps).toEqual([]);
  });

  it("renames a class and changes its timeout", () => {
    const draft = createUpdateRequestClassCommand("request-class-1", {
      name: "Read profile",
      clientTimeoutMs: 500,
    }).apply(createDraftWithSteps());

    expect(draft.requestClasses[0]).toMatchObject({ name: "Read profile", clientTimeoutMs: 500 });
  });

  it("appends steps in order with default demands", () => {
    const draft = createDraftWithSteps();

    expect(stepNodes(draft)).toEqual(["api", "cache", "db"]);
    expect(draft.requestClasses[0]?.steps[0]).toMatchObject({
      cpuTimeMs: 1,
      diskIops: 0,
      connectionHoldTimeMs: 0,
    });
  });

  it("updates only the demands that are patched", () => {
    const draft = createUpdateRequestStepCommand("request-class-1", 2, {
      cpuTimeMs: 8,
      queryType: "write",
    }).apply(createDraftWithSteps());

    expect(draft.requestClasses[0]?.steps[2]).toMatchObject({
      nodeId: "db",
      cpuTimeMs: 8,
      queryType: "write",
      diskIops: 0,
    });
  });

  it("clears the query type with null", () => {
    const withQuery = createUpdateRequestStepCommand("request-class-1", 2, {
      queryType: "write",
    }).apply(createDraftWithSteps());

    const cleared = createUpdateRequestStepCommand("request-class-1", 2, {
      queryType: null,
    }).apply(withQuery);

    expect(
      cleared.requestClasses[0]?.steps[2] && "queryType" in cleared.requestClasses[0].steps[2],
    ).toBe(false);
  });

  it("moves a step up or down and ignores moves past the ends", () => {
    const draft = createDraftWithSteps();

    expect(stepNodes(createMoveRequestStepCommand("request-class-1", 2, -1).apply(draft))).toEqual([
      "api",
      "db",
      "cache",
    ]);
    expect(stepNodes(createMoveRequestStepCommand("request-class-1", 0, -1).apply(draft))).toEqual([
      "api",
      "cache",
      "db",
    ]);
    expect(stepNodes(createMoveRequestStepCommand("request-class-1", 2, 1).apply(draft))).toEqual([
      "api",
      "cache",
      "db",
    ]);
  });

  it("removes a step", () => {
    const draft = createRemoveRequestStepCommand("request-class-1", 1).apply(
      createDraftWithSteps(),
    );

    expect(stepNodes(draft)).toEqual(["api", "db"]);
  });

  it("leaves other classes untouched", () => {
    const draft = createAddRequestClassCommand().apply(createDraftWithSteps());

    const edited = createRemoveRequestStepCommand("request-class-1", 0).apply(draft);

    expect(edited.requestClasses[1]).toBe(draft.requestClasses[1]);
  });
});
