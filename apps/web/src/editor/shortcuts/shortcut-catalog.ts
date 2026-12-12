import type { MessageKey } from "../../i18n/message-types";
import type { EditorShortcut } from "./match-shortcut";

/** One shortcut as it is told to the user: the keys, and what it does. */
export interface ShortcutEntry {
  readonly id: EditorShortcut;
  /** Keys in order, written for a PC; on a Mac `Ctrl` is shown as the command key. */
  readonly keys: readonly string[];
  readonly label: MessageKey;
}

/** Every shortcut the editor has. The list shown to the user and the handler read from here. */
export const SHORTCUTS: readonly ShortcutEntry[] = [
  { id: "undo", keys: ["Ctrl", "Z"], label: "shortcut.undo" },
  { id: "redo", keys: ["Ctrl", "Shift", "Z"], label: "shortcut.redo" },
  { id: "duplicate", keys: ["Ctrl", "D"], label: "shortcut.duplicate" },
  { id: "select-all", keys: ["Ctrl", "A"], label: "shortcut.selectAll" },
  { id: "delete", keys: ["Delete"], label: "shortcut.delete" },
  { id: "clear-selection", keys: ["Esc"], label: "shortcut.clearSelection" },
  { id: "fit-view", keys: ["F"], label: "shortcut.fitView" },
  { id: "help", keys: ["?"], label: "shortcut.help" },
];

/** The keys of a shortcut for the platform: the command key stands for Ctrl on a Mac. */
export function describeKeys(keys: readonly string[], isMac: boolean): string {
  return keys.map((key) => (isMac && key === "Ctrl" ? "⌘" : key)).join(" + ");
}

export function isMacPlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
}
