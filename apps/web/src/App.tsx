import { ArchitectureCanvasContainer } from "./editor/canvas/ArchitectureCanvasContainer";
import { ComponentPaletteContainer } from "./editor/palette/ComponentPaletteContainer";
import { InspectorContainer } from "./editor/inspector/InspectorContainer";
import { BottomPanelContainer } from "./editor/panel/BottomPanelContainer";
import { AppShell } from "./shell/AppShell";
import { ThemeToggleContainer } from "./theme";

export function App() {
  return (
    <AppShell
      headerActions={<ThemeToggleContainer />}
      palette={<ComponentPaletteContainer />}
      inspector={<InspectorContainer />}
      bottomPanel={<BottomPanelContainer />}
      canvas={<ArchitectureCanvasContainer />}
    />
  );
}
