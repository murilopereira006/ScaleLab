import {
  EMPTY_HISTORY,
  canRedo,
  canUndo,
  createEmptyProjectDraft,
  describeRedo,
  describeUndo,
  executeCommand,
  redo,
  undo,
  type EditorCommand,
  type EditorHistory,
  type ProjectDraft,
} from "@scalelab/application";
import { create } from "zustand";

/** Domain state: the project being edited. Persistent, and the only thing saved or exported. */
interface DocumentState {
  readonly draft: ProjectDraft;
  /** Editing history. Interface level: never saved with the project. */
  readonly history: EditorHistory;
  /** Loads a different project and forgets the editing history of the previous one. */
  readonly replaceDraft: (draft: ProjectDraft) => void;
  /** Applies a user intent to the draft and records it for undo. */
  readonly execute: (command: EditorCommand) => void;
  readonly undo: () => void;
  readonly redo: () => void;
}

export const useDocumentStore = create<DocumentState>()((set) => ({
  draft: createEmptyProjectDraft(),
  history: EMPTY_HISTORY,
  replaceDraft: (draft) => {
    set({ draft, history: EMPTY_HISTORY });
  },
  execute: (command) => {
    set((state) => executeCommand(state.history, state.draft, command));
  },
  undo: () => {
    set((state) => undo(state.history) ?? state);
  },
  redo: () => {
    set((state) => redo(state.history) ?? state);
  },
}));

export const selectDraft = (state: DocumentState) => state.draft;
export const selectArchitecture = (state: DocumentState) => state.draft.architecture;
export const selectNodes = (state: DocumentState) => state.draft.architecture.nodes;
export const selectEdges = (state: DocumentState) => state.draft.architecture.edges;
export const selectNodePositions = (state: DocumentState) => state.draft.layout.nodePositions;
export const selectReplaceDraft = (state: DocumentState) => state.replaceDraft;
export const selectExecute = (state: DocumentState) => state.execute;
export const selectUndo = (state: DocumentState) => state.undo;
export const selectRedo = (state: DocumentState) => state.redo;
export const selectCanUndo = (state: DocumentState) => canUndo(state.history);
export const selectCanRedo = (state: DocumentState) => canRedo(state.history);
export const selectUndoLabel = (state: DocumentState) => describeUndo(state.history);
export const selectRedoLabel = (state: DocumentState) => describeRedo(state.history);
