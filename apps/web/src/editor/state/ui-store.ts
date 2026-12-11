import { create } from "zustand";

/** Interface state: temporary and never persisted or exported. */
interface UiState {
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeId: string | null;
  /** Feedback about a rejected action, shown over the canvas until dismissed. */
  readonly notice: string | null;
  readonly showNotice: (message: string) => void;
  readonly dismissNotice: () => void;
  readonly selectNodes: (nodeIds: readonly string[]) => void;
  readonly selectEdge: (edgeId: string | null) => void;
  readonly clearSelection: () => void;
}

export const useUiStore = create<UiState>()((set) => ({
  selectedNodeIds: [],
  selectedEdgeId: null,
  notice: null,
  showNotice: (message) => {
    set({ notice: message });
  },
  dismissNotice: () => {
    set({ notice: null });
  },
  selectNodes: (nodeIds) => {
    set({ selectedNodeIds: nodeIds, selectedEdgeId: null });
  },
  selectEdge: (edgeId) => {
    set({ selectedEdgeId: edgeId, selectedNodeIds: [] });
  },
  clearSelection: () => {
    set({ selectedNodeIds: [], selectedEdgeId: null });
  },
}));

export const selectSelectedNodeIds = (state: UiState) => state.selectedNodeIds;
export const selectSelectedEdgeId = (state: UiState) => state.selectedEdgeId;
export const selectNotice = (state: UiState) => state.notice;
