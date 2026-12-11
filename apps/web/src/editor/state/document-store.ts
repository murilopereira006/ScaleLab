import { createEmptyProjectDraft, type ProjectDraft } from "@scalelab/application";
import { create } from "zustand";

/** Domain state: the project being edited. Persistent, and the only thing saved or exported. */
interface DocumentState {
  readonly draft: ProjectDraft;
  readonly replaceDraft: (draft: ProjectDraft) => void;
}

export const useDocumentStore = create<DocumentState>()((set) => ({
  draft: createEmptyProjectDraft(),
  replaceDraft: (draft) => {
    set({ draft });
  },
}));

export const selectDraft = (state: DocumentState) => state.draft;
export const selectArchitecture = (state: DocumentState) => state.draft.architecture;
export const selectNodes = (state: DocumentState) => state.draft.architecture.nodes;
export const selectEdges = (state: DocumentState) => state.draft.architecture.edges;
export const selectNodePositions = (state: DocumentState) => state.draft.layout.nodePositions;
export const selectReplaceDraft = (state: DocumentState) => state.replaceDraft;
