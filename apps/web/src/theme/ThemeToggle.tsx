import { useId, type ChangeEvent } from "react";
import { isThemePreference } from "./resolve-theme";
import { THEME_PREFERENCE_LABELS } from "./theme.constants";
import type { ThemePreference } from "./theme.types";

interface ThemeToggleProps {
  readonly preference: ThemePreference;
  readonly onPreferenceChange: (preference: ThemePreference) => void;
}

const THEME_PREFERENCES = Object.keys(THEME_PREFERENCE_LABELS).filter(isThemePreference);

export function ThemeToggle({ preference, onPreferenceChange }: ThemeToggleProps) {
  const selectId = useId();

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    const selectedValue = event.target.value;
    if (isThemePreference(selectedValue)) {
      onPreferenceChange(selectedValue);
    }
  }

  return (
    <div className="flex items-center gap-2 text-sm">
      <label htmlFor={selectId} className="text-content-muted">
        Theme
      </label>
      <select
        id={selectId}
        value={preference}
        onChange={handleChange}
        className="rounded-sm border border-border bg-surface px-2 py-1 text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {THEME_PREFERENCES.map((option) => (
          <option key={option} value={option}>
            {THEME_PREFERENCE_LABELS[option]}
          </option>
        ))}
      </select>
    </div>
  );
}
