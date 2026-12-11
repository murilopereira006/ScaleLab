import type { ProjectRepository } from "@scalelab/application";
import { ArchitectureCanvasContainer } from "./editor/canvas/ArchitectureCanvasContainer";
import { defaultProjectRepository } from "./editor/persistence/project-repository-instance";
import { SaveStatus } from "./editor/persistence/SaveStatus";
import { useProjectPersistence } from "./editor/persistence/useProjectPersistence";
import { ComponentPaletteContainer } from "./editor/palette/ComponentPaletteContainer";
import { InspectorContainer } from "./editor/inspector/InspectorContainer";
import { BottomPanelContainer } from "./editor/panel/BottomPanelContainer";
import { useEditorShortcuts } from "./editor/shortcuts/useEditorShortcuts";
import { EditorToolbarContainer } from "./editor/toolbar/EditorToolbarContainer";
import { AppShell } from "./shell/AppShell";
import { ThemeToggleContainer } from "./theme";

interface AppProps {
  /** Where the project is saved. Defaults to this browser's IndexedDB. */
  readonly repository?: ProjectRepository;
}

export function App({ repository = defaultProjectRepository }: AppProps) {
  useEditorShortcuts();
  const persistenceStatus = useProjectPersistence(repository);

  return (
    <AppShell
      headerActions={
        <div className="flex items-center gap-4">
          <SaveStatus status={persistenceStatus} />
          <EditorToolbarContainer />
          <ThemeToggleContainer />
        </div>
      }
      palette={<ComponentPaletteContainer />}
      inspector={<InspectorContainer />}
      bottomPanel={<BottomPanelContainer />}
      canvas={<ArchitectureCanvasContainer />}
    />
  );
}
