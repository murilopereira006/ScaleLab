import { useId, type ChangeEvent } from "react";
import { useI18n } from "../i18n";
import { MOTION_PREFERENCES, isMotionPreference, type MotionPreference } from "./motion-preference";
import { useMotionStore } from "./use-motion";

interface MotionToggleProps {
  readonly preference: MotionPreference;
  readonly onPreferenceChange: (preference: MotionPreference) => void;
}

export function MotionToggle({ preference, onPreferenceChange }: MotionToggleProps) {
  const { t } = useI18n();
  const selectId = useId();

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    if (isMotionPreference(event.target.value)) {
      onPreferenceChange(event.target.value);
    }
  }

  return (
    <div className="flex items-center gap-2 text-sm">
      <label htmlFor={selectId} className="text-content-muted">
        {t("motion.label")}
      </label>
      <select
        id={selectId}
        value={preference}
        onChange={handleChange}
        className="rounded-sm border border-border bg-surface px-2 py-1 text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {MOTION_PREFERENCES.map((option) => (
          <option key={option} value={option}>
            {t(`motion.option.${option}`)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function MotionToggleContainer() {
  const preference = useMotionStore((state) => state.preference);
  const setPreference = useMotionStore((state) => state.setPreference);
  return <MotionToggle preference={preference} onPreferenceChange={setPreference} />;
}
