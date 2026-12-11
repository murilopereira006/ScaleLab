import { ThemeToggle } from "./ThemeToggle";
import { useTheme } from "./useTheme";

export function ThemeToggleContainer() {
  const { preference, setPreference } = useTheme();

  return <ThemeToggle preference={preference} onPreferenceChange={setPreference} />;
}
