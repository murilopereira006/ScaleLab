import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft, projectDraftSchema, type ProjectDraft } from "../project-draft";
import { locateIssueSubject } from "./locate-issue-subject";

const draft: ProjectDraft = projectDraftSchema.parse({
  ...createEmptyProjectDraft(),
  architecture: {
    name: "T",
    nodes: [
      { id: "a", componentType: "x", name: "A", config: {} },
      { id: "b", componentType: "x", name: "B", config: {} },
    ],
    edges: [
      { id: "e1", sourceNodeId: "a", sourcePortId: "p", targetNodeId: "b", targetPortId: "p" },
    ],
  },
  requestClasses: [{ id: "read", name: "Read", clientTimeoutMs: 1, steps: [] }],
  workload: {
    profile: { kind: "constant", requestsPerSecond: 1 },
    durationMs: 1,
    classMix: [],
    arrivalModel: "poisson",
  },
});

const issue = (path: (string | number)[]) => ({ code: "X", message: "m", path });

describe("locateIssueSubject", () => {
  it("finds the node, edge and request class an issue points to by position", () => {
    expect(locateIssueSubject(draft, issue(["nodes", 1, "config", "replicas"]))).toEqual({
      kind: "node",
      id: "b",
    });
    expect(locateIssueSubject(draft, issue(["edges", 0, "sourcePortId"]))).toEqual({
      kind: "edge",
      id: "e1",
    });
    expect(locateIssueSubject(draft, issue(["requestClasses", 0, "steps", 2]))).toEqual({
      kind: "request-class",
      id: "read",
    });
  });

  it("finds the workload", () => {
    expect(locateIssueSubject(draft, issue(["workload", "classMix", 0]))).toEqual({
      kind: "workload",
    });
  });

  it("returns null for project level problems and stale positions", () => {
    expect(locateIssueSubject(draft, issue(["requestClasses"]))).toBeNull();
    expect(locateIssueSubject(draft, issue(["edges"]))).toBeNull();
    expect(locateIssueSubject(draft, issue(["nodes", 9]))).toBeNull();
    expect(locateIssueSubject(draft, issue(["systems", 0]))).toBeNull();
    expect(locateIssueSubject({ ...draft, workload: null }, issue(["workload"]))).toBeNull();
  });
});
