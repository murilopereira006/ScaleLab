import type { EditorCommand } from "../editor-commands";
import type { ProjectDraft } from "../project-draft";

/** One undoable step: the draft before and after a command (or a run of merged commands). */
interface HistoryEntry {
  readonly label: string;
  readonly coalesceKey: string | undefined;
  readonly before: ProjectDraft;
  readonly after: ProjectDraft;
}

/**
 * Undo and redo stacks of the editing session. Because drafts are immutable and share
 * structure, keeping the before and after of each step is cheap, and it makes undo exact
 * whatever the command did. It is separate from the simulation's intervention log.
 */
export interface EditorHistory {
  readonly past: readonly HistoryEntry[];
  readonly future: readonly HistoryEntry[];
}

export interface HistoryResult {
  readonly draft: ProjectDraft;
  readonly history: EditorHistory;
}

/** Oldest steps are dropped beyond this many, bounding memory in long sessions. */
export const MAX_HISTORY_DEPTH = 200;

export const EMPTY_HISTORY: EditorHistory = { past: [], future: [] };

/** Applies a command and records it. A command that changes nothing leaves history untouched. */
export function executeCommand(
  history: EditorHistory,
  draft: ProjectDraft,
  command: EditorCommand,
): HistoryResult {
  const after = command.apply(draft);
  if (after === draft) {
    return { draft, history };
  }

  const last = history.past.at(-1);
  const mergeTarget =
    last !== undefined &&
    command.coalesceKey !== undefined &&
    last.coalesceKey === command.coalesceKey &&
    last.after === draft
      ? last
      : undefined;
  const entry: HistoryEntry =
    mergeTarget === undefined
      ? { label: command.label, coalesceKey: command.coalesceKey, before: draft, after }
      : { ...mergeTarget, after };
  const kept = mergeTarget === undefined ? history.past : history.past.slice(0, -1);

  return {
    draft: after,
    history: { past: [...kept, entry].slice(-MAX_HISTORY_DEPTH), future: [] },
  };
}

export function canUndo(history: EditorHistory): boolean {
  return history.past.length > 0;
}

export function canRedo(history: EditorHistory): boolean {
  return history.future.length > 0;
}

/** Label of the step `undo` would revert, for button tooltips. */
export function describeUndo(history: EditorHistory): string | null {
  return history.past.at(-1)?.label ?? null;
}

export function describeRedo(history: EditorHistory): string | null {
  return history.future.at(-1)?.label ?? null;
}

/** Reverts the latest step, or returns null when there is nothing to undo. */
export function undo(history: EditorHistory): HistoryResult | null {
  const entry = history.past.at(-1);
  if (entry === undefined) {
    return null;
  }
  return {
    draft: entry.before,
    history: { past: history.past.slice(0, -1), future: [...history.future, entry] },
  };
}

/** Reapplies the latest undone step, or returns null when there is nothing to redo. */
export function redo(history: EditorHistory): HistoryResult | null {
  const entry = history.future.at(-1);
  if (entry === undefined) {
    return null;
  }
  return {
    draft: entry.after,
    history: { past: [...history.past, entry], future: history.future.slice(0, -1) },
  };
}
