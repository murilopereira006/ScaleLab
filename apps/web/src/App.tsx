import { ArchitectureCanvasContainer } from "./editor/canvas/ArchitectureCanvasContainer";
import { ComponentPaletteContainer } from "./editor/palette/ComponentPaletteContainer";
import { InspectorContainer } from "./editor/inspector/InspectorContainer";
import { RequestClassEditorContainer } from "./editor/request-classes/RequestClassEditorContainer";
import { AppShell } from "./shell/AppShell";
import { ThemeToggleContainer } from "./theme";

export function App() {
  return (
    <AppShell
      headerActions={<ThemeToggleContainer />}
      palette={<ComponentPaletteContainer />}
      inspector={<InspectorContainer />}
      bottomPanel={<RequestClassEditorContainer />}
      canvas={<ArchitectureCanvasContainer />}
    />
  );
}
