import type { ProjectDraft } from "../project-draft";

/**
 * One user intent that changes the project, such as adding a node or moving a selection.
 * Commands are pure: they return a new draft and never mutate the previous one, which is what
 * makes undo and redo possible.
 */
export interface EditorCommand {
  /** Human readable description, shown on undo and redo controls. */
  readonly label: string;
  readonly apply: (draft: ProjectDraft) => ProjectDraft;
  /**
   * Consecutive commands with the same key are merged into one history step, so typing a
   * number digit by digit can be undone in a single action.
   */
  readonly coalesceKey?: string;
}
