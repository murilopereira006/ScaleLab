import { create } from "zustand";
import type { Confirmation } from "../confirmations/ConfirmDialog";
import type { ProjectMessage } from "../project-io/ProjectMessageBanner";

export type PanelTabId =
  | "request-classes"
  | "workload"
  | "validation"
  | "preview"
  | "simulation"
  | "cost"
  | "advisor"
  | "scenarios"
  | "systems"
  | "c4"
  | "learn"
  | "reference";

/** Interface state: temporary and never persisted or exported. */
interface UiState {
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeId: string | null;
  /** Feedback about a rejected action, shown over the canvas until dismissed. */
  /** A destructive action waiting for the user's answer. */
  readonly pendingConfirmation: Confirmation | null;
  readonly requestConfirmation: (confirmation: Confirmation) => void;
  readonly confirmPending: () => void;
  readonly cancelConfirmation: () => void;
  /** Which section of the bottom panel is open. */
  readonly activePanelTab: PanelTabId;
  readonly setActivePanelTab: (tab: PanelTabId) => void;
  /** The challenge open in the Learn tab, kept while the user visits other tabs. */
  readonly learnChallengeId: string | null;
  readonly selectLearnChallenge: (challengeId: string | null) => void;
  /** The list of keyboard shortcuts is open. */
  readonly isShortcutsOpen: boolean;
  readonly openShortcuts: () => void;
  readonly closeShortcuts: () => void;
  readonly selectedRequestClassId: string | null;
  readonly selectRequestClass: (requestClassId: string | null) => void;
  /** Result of a project level action such as import or export, until dismissed. */
  readonly projectMessage: ProjectMessage | null;
  readonly showProjectMessage: (message: ProjectMessage) => void;
  readonly dismissProjectMessage: () => void;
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

export const useUiStore = create<UiState>()((set, get) => ({
  selectedNodeIds: [],
  selectedEdgeId: null,
  pendingConfirmation: null,
  requestConfirmation: (confirmation) => {
    set({ pendingConfirmation: confirmation });
  },
  confirmPending: () => {
    const { pendingConfirmation } = get();
    set({ pendingConfirmation: null });
    pendingConfirmation?.onConfirm();
  },
  cancelConfirmation: () => {
    set({ pendingConfirmation: null });
  },
  activePanelTab: "request-classes",
  setActivePanelTab: (tab) => {
    set({ activePanelTab: tab });
  },
  learnChallengeId: null,
  selectLearnChallenge: (challengeId) => {
    set({ learnChallengeId: challengeId });
  },
  isShortcutsOpen: false,
  openShortcuts: () => {
    set({ isShortcutsOpen: true });
  },
  closeShortcuts: () => {
    set({ isShortcutsOpen: false });
  },
  selectedRequestClassId: null,
  selectRequestClass: (requestClassId) => {
    set({ selectedRequestClassId: requestClassId });
  },
  projectMessage: null,
  showProjectMessage: (message) => {
    set({ projectMessage: message });
  },
  dismissProjectMessage: () => {
    set({ projectMessage: null });
  },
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
export const selectProjectMessage = (state: UiState) => state.projectMessage;
export const selectActivePanelTab = (state: UiState) => state.activePanelTab;
export const selectSelectedRequestClassId = (state: UiState) => state.selectedRequestClassId;
export const selectPendingConfirmation = (state: UiState) => state.pendingConfirmation;
