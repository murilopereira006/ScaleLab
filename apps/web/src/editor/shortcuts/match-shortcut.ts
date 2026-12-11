export type EditorShortcut = "undo" | "redo" | "delete";

interface KeyboardEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

/** Maps a key press to an editor shortcut: Delete, or Ctrl or Cmd with Z, Shift+Z or Y. */
export function matchShortcut(event: KeyboardEventLike): EditorShortcut | null {
  if (
    (event.key === "Delete" || event.key === "Backspace") &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  ) {
    return "delete";
  }
  const hasCommandKey = event.ctrlKey || event.metaKey;
  if (!hasCommandKey || event.altKey) {
    return null;
  }
  const key = event.key.toLowerCase();
  if (key === "z") {
    return event.shiftKey ? "redo" : "undo";
  }
  if (key === "y" && !event.shiftKey) {
    return "redo";
  }
  return null;
}

/** Text fields keep their own undo, so shortcuts must not hijack them. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.closest("[contenteditable='true']") !== null
  );
}
