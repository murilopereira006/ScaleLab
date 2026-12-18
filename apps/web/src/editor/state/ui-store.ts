import { create } from "zustand";
import type { Confirmation } from "../confirmations/ConfirmDialog";
import type { ProjectMessage } from "../project-io/ProjectMessageBanner";

/**
 * What the learner is doing. Build: draw the architecture and describe its traffic. Simulate:
 * run it and watch it under load, the canvas locked. Challenge: a briefing with a workload, a
 * target and a budget, worked on the same canvas.
 */
export type WorkMode = "build" | "simulate" | "challenge";

export const WORK_MODES: readonly WorkMode[] = ["build", "simulate", "challenge"];

/** Sections of the dock under the canvas. Each mode shows only its own. */
export type PanelTabId =
  | "traffic"
  | "validation"
  | "preview"
  | "cost"
  | "systems"
  | "run"
  | "scenarios"
  | "advisor"
  | "challenges";

export const PANEL_TABS_BY_MODE: Readonly<Record<WorkMode, readonly PanelTabId[]>> = {
  build: ["traffic", "preview", "cost", "systems", "validation"],
  simulate: ["run", "scenarios", "advisor"],
  challenge: ["challenges", "traffic", "validation"],
};

/** Reference material opened beside the work, over it, from the menus of the bar. */
export type SheetId = "reference" | "c4";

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
  readonly mode: WorkMode;
  /** Switches the mode and opens the dock section last used in it. */
  readonly setMode: (mode: WorkMode) => void;
  /** Which section of the dock is open, per mode, so each mode keeps its own. */
  readonly panelTabByMode: Readonly<Record<WorkMode, PanelTabId>>;
  /** Opens a section of the dock, switching to the first mode that has it if needed. */
  readonly setActivePanelTab: (tab: PanelTabId) => void;
  readonly isDockCollapsed: boolean;
  readonly toggleDock: () => void;
  readonly isPaletteCollapsed: boolean;
  readonly togglePalette: () => void;
  /**
   * Speed the next run starts at, in virtual milliseconds per real millisecond. A choice of the
   * viewer about the playback, not part of the model.
   */
  readonly plannedRunSpeed: number;
  readonly setPlannedRunSpeed: (factor: number) => void;
  readonly openSheet: SheetId | null;
  readonly showSheet: (sheet: SheetId) => void;
  readonly closeSheet: () => void;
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

/** Speed a run starts at: fast enough to watch a minute of virtual time in a few seconds. */
export const DEFAULT_RUN_SPEED = 5;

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
  mode: "build",
  setMode: (mode) => {
    // The work area changes size with the mode; the diagram is fitted again into it.
    set((state) => ({ mode, fitViewRequestId: state.fitViewRequestId + 1 }));
  },
  panelTabByMode: { build: "traffic", simulate: "run", challenge: "challenges" },
  setActivePanelTab: (tab) => {
    set((state) => {
      const mode = PANEL_TABS_BY_MODE[state.mode].includes(tab)
        ? state.mode
        : (WORK_MODES.find((candidate) => PANEL_TABS_BY_MODE[candidate].includes(tab)) ??
          state.mode);
      return {
        mode,
        panelTabByMode: { ...state.panelTabByMode, [mode]: tab },
        isDockCollapsed: false,
      };
    });
  },
  isDockCollapsed: false,
  toggleDock: () => {
    set((state) => ({ isDockCollapsed: !state.isDockCollapsed }));
  },
  plannedRunSpeed: DEFAULT_RUN_SPEED,
  setPlannedRunSpeed: (factor) => {
    set({ plannedRunSpeed: factor });
  },
  isPaletteCollapsed: false,
  togglePalette: () => {
    set((state) => ({ isPaletteCollapsed: !state.isPaletteCollapsed }));
  },
  openSheet: null,
  showSheet: (sheet) => {
    set({ openSheet: sheet });
  },
  closeSheet: () => {
    set({ openSheet: null });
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
export const selectMode = (state: UiState) => state.mode;
export const selectActivePanelTab = (state: UiState) => state.panelTabByMode[state.mode];
export const selectOpenSheet = (state: UiState) => state.openSheet;
export const selectSelectedRequestClassId = (state: UiState) => state.selectedRequestClassId;
export const selectPendingConfirmation = (state: UiState) => state.pendingConfirmation;
