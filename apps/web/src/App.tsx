import { ArchitectureCanvasContainer } from "./editor/canvas/ArchitectureCanvasContainer";
import { ComponentPaletteContainer } from "./editor/palette/ComponentPaletteContainer";
import { AppShell } from "./shell/AppShell";
import { ThemeToggleContainer } from "./theme";

export function App() {
  return (
    <AppShell
      headerActions={<ThemeToggleContainer />}
      palette={<ComponentPaletteContainer />}
      canvas={<ArchitectureCanvasContainer />}
    />
  );
}
