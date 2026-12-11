import { ArchitectureCanvasContainer } from "./editor/canvas/ArchitectureCanvasContainer";
import { ComponentPaletteContainer } from "./editor/palette/ComponentPaletteContainer";
import { InspectorContainer } from "./editor/inspector/InspectorContainer";
import { BottomPanelContainer } from "./editor/panel/BottomPanelContainer";
import { useEditorShortcuts } from "./editor/shortcuts/useEditorShortcuts";
import { EditorToolbarContainer } from "./editor/toolbar/EditorToolbarContainer";
import { AppShell } from "./shell/AppShell";
import { ThemeToggleContainer } from "./theme";

export function App() {
  useEditorShortcuts();

  return (
    <AppShell
      headerActions={
        <div className="flex items-center gap-4">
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
