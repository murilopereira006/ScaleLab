import { EMPTY_HISTORY, createEmptyProjectDraft } from "@scalelab/application";
import { createAddNodeCommand } from "@scalelab/application";
import { componentRegistry } from "../component-registry";
import { beforeEach, describe, expect, it } from "vitest";
import {
  selectCanRedo,
  selectCanUndo,
  selectDraft,
  selectNodes,
  selectUndoLabel,
  useDocumentStore,
} from "./document-store";
import { selectSelectedEdgeId, selectSelectedNodeIds, useUiStore } from "./ui-store";

beforeEach(() => {
  useDocumentStore.setState({ draft: createEmptyProjectDraft(), history: EMPTY_HISTORY });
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

describe("document store history", () => {
  function addCache() {
    const definition = componentRegistry.list().find((candidate) => candidate.type === "cache");
    if (definition === undefined) {
      throw new Error("cache missing");
    }
    useDocumentStore
      .getState()
      .execute(createAddNodeCommand({ definition, position: { x: 0, y: 0 } }));
  }

  it("undoes and redoes a command", () => {
    addCache();

    useDocumentStore.getState().undo();
    expect(selectNodes(useDocumentStore.getState())).toHaveLength(0);
    expect(selectCanRedo(useDocumentStore.getState())).toBe(true);

    useDocumentStore.getState().redo();
    expect(selectNodes(useDocumentStore.getState())).toHaveLength(1);
  });

  it("labels the step that would be undone", () => {
    addCache();

    expect(selectUndoLabel(useDocumentStore.getState())).toBe("Add Cache");
  });

  it("does nothing when there is nothing to undo or redo", () => {
    const before = useDocumentStore.getState();

    before.undo();
    before.redo();

    expect(useDocumentStore.getState().draft).toBe(before.draft);
  });

  it("forgets the history when another project is loaded", () => {
    addCache();

    useDocumentStore.getState().replaceDraft(createEmptyProjectDraft("Other"));

    expect(selectCanUndo(useDocumentStore.getState())).toBe(false);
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
