import { create } from "zustand";
import { useSyncExternalStore } from "react";
import {
  REDUCED_MOTION_QUERY,
  applyMotionPreference,
  readMotionPreference,
  resolveReducedMotion,
  writeMotionPreference,
  type MotionPreference,
} from "./motion-preference";

interface MotionState {
  readonly preference: MotionPreference;
  readonly setPreference: (preference: MotionPreference) => void;
}

/** The choice about motion, shared by everything that animates and by the toggle. */
export const useMotionStore = create<MotionState>()((set) => ({
  preference: readMotionPreference(),
  setPreference: (preference) => {
    writeMotionPreference(preference);
    applyMotionPreference(preference);
    set({ preference });
  },
}));

function subscribeToSystem(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => {
    query.removeEventListener("change", onChange);
  };
}

function readSystem(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * Whether motion should be reduced: what the user chose in the application, or else what the
 * operating system asks for. It follows both while the page is open.
 */
export function usePrefersReducedMotion(): boolean {
  const preference = useMotionStore((state) => state.preference);
  const system = useSyncExternalStore(subscribeToSystem, readSystem);
  return resolveReducedMotion(preference, system);
}
