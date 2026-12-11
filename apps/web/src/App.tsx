import { AppShell } from "./shell/AppShell";
import { ThemeToggleContainer } from "./theme";

export function App() {
  return <AppShell headerActions={<ThemeToggleContainer />} />;
}
