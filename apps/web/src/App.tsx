import type { ProjectRepository } from "@scalelab/application";
import { LanguageSelect } from "./i18n";
import { ConfirmDialogContainer } from "./editor/confirmations/ConfirmDialogContainer";
import { ArchitectureCanvasContainer } from "./editor/canvas/ArchitectureCanvasContainer";
import { defaultProjectRepository } from "./editor/persistence/project-repository-instance";
import { SaveStatus } from "./editor/persistence/SaveStatus";
import { useProjectPersistence } from "./editor/persistence/useProjectPersistence";
import { ProjectFileControlsContainer } from "./editor/project-io/ProjectFileControlsContainer";
import { ProjectMessageBanner } from "./editor/project-io/ProjectMessageBanner";
import { selectProjectMessage, useUiStore } from "./editor/state/ui-store";
import { defaultAnalyticalClient } from "./editor/preview/analytical-worker-instance";
import { useAnalyticalPreview } from "./editor/preview/useAnalyticalPreview";
import { ComponentPaletteContainer } from "./editor/palette/ComponentPaletteContainer";
import { InspectorContainer } from "./editor/inspector/InspectorContainer";
import { BottomPanelContainer } from "./editor/panel/BottomPanelContainer";
import { ShortcutsDialogContainer } from "./editor/shortcuts/ShortcutsDialogContainer";
import { useEditorShortcuts } from "./editor/shortcuts/useEditorShortcuts";
import { EditorToolbarContainer } from "./editor/toolbar/EditorToolbarContainer";
import { AppShell } from "./shell/AppShell";
import { MotionToggleContainer } from "./motion";
import { ThemeToggleContainer } from "./theme";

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

  return (
    <>
      <AppShell
        headerActions={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SaveStatus status={persistenceStatus} />
            <EditorToolbarContainer />
            <ProjectFileControlsContainer />
            <LanguageSelect />
            <ThemeToggleContainer />
            <MotionToggleContainer />
          </div>
        }
        notification={
          projectMessage === null ? null : (
            <ProjectMessageBanner message={projectMessage} onDismiss={dismissProjectMessage} />
          )
        }
        palette={<ComponentPaletteContainer />}
        inspector={<InspectorContainer />}
        bottomPanel={<BottomPanelContainer />}
        canvas={<ArchitectureCanvasContainer />}
      />
      <ConfirmDialogContainer />
      <ShortcutsDialogContainer />
    </>
  );
}
