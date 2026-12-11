import { create } from "zustand";

/** Interface state: temporary and never persisted or exported. */
interface UiState {
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeId: string | null;
  /** Feedback about a rejected action, shown over the canvas until dismissed. */
  /** Incremented to ask the canvas to fit the whole diagram in view. */
  readonly fitViewRequestId: number;
  readonly requestFitView: () => void;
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
  fitViewRequestId: 0,
  requestFitView: () => {
    set((state) => ({ fitViewRequestId: state.fitViewRequestId + 1 }));
  },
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
export const selectFitViewRequestId = (state: UiState) => state.fitViewRequestId;
