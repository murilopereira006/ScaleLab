import { createEmptyProjectDraft } from "@scalelab/application";
import { beforeEach, describe, expect, it } from "vitest";
import { selectDraft, selectNodes, useDocumentStore } from "./document-store";
import { selectSelectedEdgeId, selectSelectedNodeIds, useUiStore } from "./ui-store";

beforeEach(() => {
  useDocumentStore.setState({ draft: createEmptyProjectDraft() });
  useUiStore.setState({ selectedNodeIds: [], selectedEdgeId: null });
});

describe("document store", () => {
  it("starts with an empty project", () => {
    expect(selectNodes(useDocumentStore.getState())).toEqual([]);
  });

  it("replaces the draft", () => {
    const draft = createEmptyProjectDraft("Another project");

    useDocumentStore.getState().replaceDraft(draft);

    expect(selectDraft(useDocumentStore.getState())).toBe(draft);
  });
});

describe("ui store", () => {
  it("selecting nodes clears the selected edge", () => {
    useUiStore.getState().selectEdge("e1");

    useUiStore.getState().selectNodes(["a", "b"]);

    expect(selectSelectedNodeIds(useUiStore.getState())).toEqual(["a", "b"]);
    expect(selectSelectedEdgeId(useUiStore.getState())).toBeNull();
  });

  it("selecting an edge clears the selected nodes", () => {
    useUiStore.getState().selectNodes(["a"]);

    useUiStore.getState().selectEdge("e1");

    expect(selectSelectedNodeIds(useUiStore.getState())).toEqual([]);
    expect(selectSelectedEdgeId(useUiStore.getState())).toBe("e1");
  });

  it("does not touch the document when the selection changes", () => {
    const before = useDocumentStore.getState().draft;

    useUiStore.getState().selectNodes(["a"]);

    expect(useDocumentStore.getState().draft).toBe(before);
  });
});
