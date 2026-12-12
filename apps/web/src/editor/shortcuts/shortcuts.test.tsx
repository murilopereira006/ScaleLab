import {
  EMPTY_HISTORY,
  createAddNodeCommand,
  createEmptyProjectDraft,
} from "@scalelab/application";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { componentRegistry } from "../component-registry";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { isEditableTarget, matchShortcut } from "./match-shortcut";
import { useEditorShortcuts } from "./useEditorShortcuts";

const key = (overrides: Partial<Parameters<typeof matchShortcut>[0]>) => ({
  key: "z",
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...overrides,
});

describe("matchShortcut", () => {
  it.each([
    [key({ ctrlKey: true }), "undo"],
    [key({ metaKey: true }), "undo"],
    [key({ ctrlKey: true, shiftKey: true, key: "Z" }), "redo"],
    [key({ ctrlKey: true, key: "y" }), "redo"],
    [key({ key: "Delete" }), "delete"],
    [key({ key: "Backspace" }), "delete"],
    [key({ ctrlKey: true, key: "d" }), "duplicate"],
    [key({ metaKey: true, key: "a" }), "select-all"],
    [key({ key: "Escape" }), "clear-selection"],
    [key({ key: "f" }), "fit-view"],
    [key({ key: "?", shiftKey: true }), "help"],
  ] as const)("recognizes %j as %s", (event, expected) => {
    expect(matchShortcut(event)).toBe(expected);
  });

  it.each([
    key({}),
    key({ ctrlKey: true, altKey: true }),
    key({ ctrlKey: true, shiftKey: true, key: "a" }),
    key({ ctrlKey: true, key: "f" }),
    key({ altKey: true, key: "f" }),
    key({ shiftKey: true, key: "F" }),
    key({ ctrlKey: true, shiftKey: true, key: "y" }),
  ])("ignores %j", (event) => {
    expect(matchShortcut(event)).toBeNull();
  });
});

describe("isEditableTarget", () => {
  it("is true for form fields and false for other elements", () => {
    expect(isEditableTarget(document.createElement("input"))).toBe(true);
    expect(isEditableTarget(document.createElement("select"))).toBe(true);
    expect(isEditableTarget(document.createElement("div"))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

function ShortcutHost() {
  useEditorShortcuts();
  return <input aria-label="Field" />;
}

describe("useEditorShortcuts", () => {
  beforeEach(() => {
    useDocumentStore.setState({ draft: createEmptyProjectDraft(), history: EMPTY_HISTORY });
    useUiStore.setState({
      selectedNodeIds: [],
      selectedEdgeId: null,
      pendingConfirmation: null,
      isShortcutsOpen: false,
    });
    const definition = componentRegistry.list().find((candidate) => candidate.type === "cache");
    if (definition === undefined) {
      throw new Error("cache missing");
    }
    useDocumentStore
      .getState()
      .execute(createAddNodeCommand({ definition, position: { x: 0, y: 0 } }));
  });

  const nodeCount = () => useDocumentStore.getState().draft.architecture.nodes.length;

  it("duplicates and selects all from the keyboard, and clears the selection with Escape", () => {
    render(<ShortcutHost />);
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(useUiStore.getState().selectedNodeIds).toHaveLength(1);

    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    expect(nodeCount()).toBe(2);
    // The copy is the selection now.
    expect(useUiStore.getState().selectedNodeIds).toHaveLength(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(useUiStore.getState().selectedNodeIds).toEqual([]);
  });

  it("asks for the view to fit with F and opens the list of shortcuts with ?", () => {
    render(<ShortcutHost />);
    const before = useUiStore.getState().fitViewRequestId;
    fireEvent.keyDown(window, { key: "f" });
    expect(useUiStore.getState().fitViewRequestId).toBe(before + 1);

    fireEvent.keyDown(window, { key: "?", shiftKey: true });
    expect(useUiStore.getState().isShortcutsOpen).toBe(true);
  });

  it("leaves the keyboard alone while a dialog is open", () => {
    useUiStore.setState({ isShortcutsOpen: true });
    render(<ShortcutHost />);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(nodeCount()).toBe(1);
  });

  it("undoes and redoes from the keyboard", () => {
    render(<ShortcutHost />);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(nodeCount()).toBe(0);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true });
    expect(nodeCount()).toBe(1);
  });

  it("leaves undo to the browser while typing in a field", () => {
    render(<ShortcutHost />);

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Field" }), { key: "z", ctrlKey: true });

    expect(nodeCount()).toBe(1);
  });

  it("asks for confirmation when Delete is pressed with a component selected", () => {
    useUiStore.getState().selectNodes(["cache-1"]);
    render(<ShortcutHost />);

    fireEvent.keyDown(window, { key: "Delete" });

    expect(useUiStore.getState().pendingConfirmation?.title).toBe("Delete component?");
    expect(nodeCount()).toBe(1);
  });

  it("does nothing on Delete without a selection or while typing in a field", () => {
    render(<ShortcutHost />);
    fireEvent.keyDown(window, { key: "Delete" });
    useUiStore.getState().selectNodes(["cache-1"]);

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Field" }), { key: "Backspace" });

    expect(useUiStore.getState().pendingConfirmation).toBeNull();
  });

  it("stops listening once unmounted", () => {
    const { unmount } = render(<ShortcutHost />);
    unmount();

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });

    expect(nodeCount()).toBe(1);
  });
});
