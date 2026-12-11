import { mapGraphToSimulationInput, validateProjectDraft } from "@scalelab/application";
import { useEffect } from "react";
import { AnalysisCancelledError, type AnalyticalWorkerClient } from "../../simulation";
import { componentRegistry } from "../component-registry";
import { useDocumentStore } from "../state/document-store";
import { readLatestResult, usePreviewStore } from "./preview-store";

/** Time without edits before the estimate is recalculated, so dragging a node does not recompute it. */
export const PREVIEW_DEBOUNCE_MS = 400;

/**
 * Keeps the analytical estimate in step with the project: after every pause in editing it
 * recalculates in a worker, cancelling any calculation still running. A project that is not
 * complete enough is reported as such instead of being analyzed.
 */
export function useAnalyticalPreview(client: AnalyticalWorkerClient): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastDraft = useDocumentStore.getState().draft;

    async function recalculate() {
      const { draft } = useDocumentStore.getState();
      const { preview, setPreview } = usePreviewStore.getState();
      const issues = validateProjectDraft(draft, componentRegistry);
      if (issues.length > 0) {
        client.cancel();
        setPreview({ status: "incomplete", issueCount: issues.length });
        return;
      }
      setPreview({ status: "analyzing", previous: readLatestResult(preview) });
      try {
        const result = await client.run(mapGraphToSimulationInput(draft));
        usePreviewStore.getState().setPreview({ status: "ready", result });
      } catch (error) {
        if (!(error instanceof AnalysisCancelledError)) {
          usePreviewStore.getState().setPreview({ status: "failed" });
        }
      }
    }

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => void recalculate(), PREVIEW_DEBOUNCE_MS);
    }

    const unsubscribe = useDocumentStore.subscribe((state) => {
      if (state.draft !== lastDraft) {
        lastDraft = state.draft;
        schedule();
      }
    });
    schedule();

    return () => {
      unsubscribe();
      clearTimeout(timer);
      client.dispose();
    };
  }, [client]);
}
