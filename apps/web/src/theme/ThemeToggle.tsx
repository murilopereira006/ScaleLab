import { useId, type ChangeEvent } from "react";
import { isThemePreference } from "./resolve-theme";
import { useI18n } from "../i18n";
import type { ThemePreference } from "./theme.types";

interface ThemeToggleProps {
  readonly preference: ThemePreference;
  readonly onPreferenceChange: (preference: ThemePreference) => void;
}

const THEME_PREFERENCES: readonly ThemePreference[] = ["system", "light", "dark"];

export function ThemeToggle({ preference, onPreferenceChange }: ThemeToggleProps) {
  const { t } = useI18n();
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
        {t("theme.label")}
      </label>
      <select
        id={selectId}
        value={preference}
        onChange={handleChange}
        className="rounded-sm border border-border bg-surface px-2 py-1 text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {THEME_PREFERENCES.map((option) => (
          <option key={option} value={option}>
            {t(`theme.option.${option}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
