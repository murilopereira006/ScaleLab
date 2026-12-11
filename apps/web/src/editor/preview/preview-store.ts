import type { AnalyticalResult } from "@scalelab/analytical-engine";
import { create } from "zustand";

/** What the analytical preview currently has to show. */
export type PreviewState =
  /** The project is missing something an analysis needs; `issueCount` says how much. */
  | { readonly status: "incomplete"; readonly issueCount: number }
  | { readonly status: "analyzing"; readonly previous: AnalyticalResult | null }
  | { readonly status: "ready"; readonly result: AnalyticalResult }
  | { readonly status: "failed" };

interface PreviewStore {
  readonly preview: PreviewState;
  readonly setPreview: (preview: PreviewState) => void;
}

export const usePreviewStore = create<PreviewStore>()((set) => ({
  preview: { status: "incomplete", issueCount: 0 },
  setPreview: (preview) => {
    set({ preview });
  },
}));

export const selectPreview = (state: PreviewStore) => state.preview;

/** The latest result, even while a newer one is being calculated. */
export function readLatestResult(preview: PreviewState): AnalyticalResult | null {
  if (preview.status === "ready") {
    return preview.result;
  }
  return preview.status === "analyzing" ? preview.previous : null;
}
