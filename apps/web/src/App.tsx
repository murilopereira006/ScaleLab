import type { ProjectRepository } from "@scalelab/application";
import { ConfirmDialogContainer } from "./editor/confirmations/ConfirmDialogContainer";
import { ArchitectureCanvasContainer } from "./editor/canvas/ArchitectureCanvasContainer";
import { defaultProjectRepository } from "./editor/persistence/project-repository-instance";
import { SaveStatus } from "./editor/persistence/SaveStatus";
import { useProjectPersistence } from "./editor/persistence/useProjectPersistence";
import { ProjectMessageBanner } from "./editor/project-io/ProjectMessageBanner";
import {
  selectMode,
  selectProjectMessage,
  selectSelectedEdgeId,
  selectSelectedNodeIds,
  useUiStore,
} from "./editor/state/ui-store";
import { defaultAnalyticalClient } from "./editor/preview/analytical-worker-instance";
import { useAnalyticalPreview } from "./editor/preview/useAnalyticalPreview";
import { ComponentPaletteContainer } from "./editor/palette/ComponentPaletteContainer";
import { InspectorContainer } from "./editor/inspector/InspectorContainer";
import { BottomPanelContainer } from "./editor/panel/BottomPanelContainer";
import { ShortcutsDialogContainer } from "./editor/shortcuts/ShortcutsDialogContainer";
import { useEditorShortcuts } from "./editor/shortcuts/useEditorShortcuts";
import { EditorToolbarContainer } from "./editor/toolbar/EditorToolbarContainer";
import { RunBarContainer } from "./editor/simulation/run-bar/RunBarContainer";
import { AppShell } from "./shell/AppShell";
import { HelpMenuContainer } from "./shell/HelpMenuContainer";
import { LockedCanvasNotice } from "./shell/LockedCanvasNotice";
import { ModeSwitchContainer, WORKSPACE_ID } from "./shell/ModeSwitchContainer";
import { ProjectMenuContainer } from "./shell/ProjectMenuContainer";
import { ReadinessBadgeContainer } from "./shell/ReadinessBadgeContainer";
import { SettingsMenu } from "./shell/SettingsMenu";
import { SheetHostContainer } from "./shell/SheetHostContainer";

interface AppProps {
  /** Where the project is saved. Defaults to this browser's IndexedDB. */
  readonly repository?: ProjectRepository;
}

export function App({ repository = defaultProjectRepository }: AppProps) {
  useEditorShortcuts();
  useAnalyticalPreview(defaultAnalyticalClient);
  const persistenceStatus = useProjectPersistence(repository);
  const projectMessage = useUiStore(selectProjectMessage);
  const dismissProjectMessage = useUiStore((state) => state.dismissProjectMessage);
  const mode = useUiStore(selectMode);
  const selectedNodeIds = useUiStore(selectSelectedNodeIds);
  const selectedEdgeId = useUiStore(selectSelectedEdgeId);
  const hasSelection = selectedNodeIds.length > 0 || selectedEdgeId !== null;
  const isPaletteCollapsed = useUiStore((state) => state.isPaletteCollapsed);
  const isDockCollapsed = useUiStore((state) => state.isDockCollapsed);
  const isSimulating = mode === "simulate";

  return (
    <>
      <AppShell
        barStart={
          <>
            <ProjectMenuContainer />
            <SaveStatus
              status={persistenceStatus}
              className="hidden text-xs text-on-shell-muted lg:block"
            />
          </>
        }
        barCenter={<ModeSwitchContainer />}
        barEnd={
          <>
            <ReadinessBadgeContainer />
            <HelpMenuContainer />
            <SettingsMenu />
          </>
        }
        workspaceId={WORKSPACE_ID}
        notification={
          projectMessage === null ? null : (
            <ProjectMessageBanner message={projectMessage} onDismiss={dismissProjectMessage} />
          )
        }
        palette={<ComponentPaletteContainer />}
        isPaletteCollapsed={isPaletteCollapsed}
        isPaletteHidden={isSimulating}
        inspector={<InspectorContainer />}
        isInspectorVisible={hasSelection && !isSimulating}
        canvasHeader={isSimulating ? <RunBarContainer /> : null}
        bottomPanel={<BottomPanelContainer />}
        isDockCollapsed={isDockCollapsed}
        dockSize={isSimulating ? "tall" : "regular"}
        canvas={
          <>
            <ArchitectureCanvasContainer isLocked={isSimulating} />
            <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-between gap-3 [&>*]:pointer-events-auto">
              <EditorToolbarContainer />
              {isSimulating ? <LockedCanvasNotice /> : null}
            </div>
          </>
        }
      />
      <ConfirmDialogContainer />
      <ShortcutsDialogContainer />
      <SheetHostContainer />
    </>
  );
}
