import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EditorToolbar } from "./EditorToolbar";

describe("EditorToolbar", () => {
  it("disables the buttons when there is nothing to undo or redo", () => {
    render(
      <EditorToolbar
        canUndo={false}
        canRedo={false}
        undoLabel={null}
        redoLabel={null}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onArrange={vi.fn()}
      />,
    );

    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Undo" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Redo" }).disabled).toBe(true);
  });

  it("tells which step each button affects and its shortcut", () => {
    render(
      <EditorToolbar
        canUndo
        canRedo
        undoLabel="Add Cache"
        redoLabel="Move nodes"
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onArrange={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Undo" }).getAttribute("title")).toBe(
      "Undo Add Cache (Ctrl+Z)",
    );
    expect(screen.getByRole("button", { name: "Redo" }).getAttribute("title")).toBe(
      "Redo Move nodes (Ctrl+Shift+Z)",
    );
  });

  it("offers automatic arrangement", () => {
    const onArrange = vi.fn();
    render(
      <EditorToolbar
        canUndo={false}
        canRedo={false}
        undoLabel={null}
        redoLabel={null}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onArrange={onArrange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Arrange" }));

    expect(onArrange).toHaveBeenCalledOnce();
  });

  it("reports clicks", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    render(
      <EditorToolbar
        canUndo
        canRedo
        undoLabel="x"
        redoLabel="y"
        onUndo={onUndo}
        onRedo={onRedo}
        onArrange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));

    expect(onUndo).toHaveBeenCalledOnce();
    expect(onRedo).toHaveBeenCalledOnce();
  });
});
