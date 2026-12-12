export type EditorShortcut =
  "undo" | "redo" | "delete" | "duplicate" | "select-all" | "clear-selection" | "fit-view" | "help";

interface KeyboardEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

/**
 * Maps a key press to an editor shortcut: Delete; Ctrl or Cmd with Z, Shift+Z or Y (undo and
 * redo), D (duplicate) and A (select all); Escape (clear the selection); F (fit the view); and
 * ? (the list of shortcuts).
 */
export function matchShortcut(event: KeyboardEventLike): EditorShortcut | null {
  const hasModifier = event.ctrlKey || event.metaKey || event.altKey;
  if (!hasModifier) {
    if (event.key === "Escape") {
      return "clear-selection";
    }
    if (event.key === "?") {
      return "help";
    }
    if (event.key.toLowerCase() === "f" && !event.shiftKey) {
      return "fit-view";
    }
  }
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
  if (key === "d" && !event.shiftKey) {
    return "duplicate";
  }
  if (key === "a" && !event.shiftKey) {
    return "select-all";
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
