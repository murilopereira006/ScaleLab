import { create } from "zustand";

/** Interface state: temporary and never persisted or exported. */
interface UiState {
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeId: string | null;
  readonly selectNodes: (nodeIds: readonly string[]) => void;
  readonly selectEdge: (edgeId: string | null) => void;
  readonly clearSelection: () => void;
}

export const useUiStore = create<UiState>()((set) => ({
  selectedNodeIds: [],
  selectedEdgeId: null,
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
