/** What the user chose about motion. `system` follows the operating system's setting. */
export type MotionPreference = "system" | "reduce" | "allow";

export const MOTION_PREFERENCES: readonly MotionPreference[] = ["system", "reduce", "allow"];
export const MOTION_STORAGE_KEY = "scalelab.motion";
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function isMotionPreference(value: unknown): value is MotionPreference {
  return MOTION_PREFERENCES.some((preference) => preference === value);
}

/** Whether motion is reduced, from the choice of the user and what the system asks for. */
export function resolveReducedMotion(
  preference: MotionPreference,
  systemPrefersReduced: boolean,
): boolean {
  return preference === "system" ? systemPrefersReduced : preference === "reduce";
}

/** The saved choice, or `system`: storage can be missing, and the choice is a convenience. */
export function readMotionPreference(storage: Storage = window.localStorage): MotionPreference {
  try {
    const stored = storage.getItem(MOTION_STORAGE_KEY);
    return isMotionPreference(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

export function writeMotionPreference(
  preference: MotionPreference,
  storage: Storage = window.localStorage,
): boolean {
  try {
    storage.setItem(MOTION_STORAGE_KEY, preference);
    return true;
  } catch {
    return false;
  }
}

/** Tells the style sheet which choice applies, through an attribute of the root element. */
export function applyMotionPreference(
  preference: MotionPreference,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset["motion"] = preference;
}
