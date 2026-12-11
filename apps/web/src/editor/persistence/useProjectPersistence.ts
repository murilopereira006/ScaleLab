import { type ProjectRepository } from "@scalelab/application";
import { useEffect, useState } from "react";
import { useDocumentStore } from "../state/document-store";
import type { PersistenceStatus } from "./persistence-status";

/** Time without edits before the project is written, so typing does not write on every key. */
export const AUTOSAVE_DELAY_MS = 500;

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/**
 * Restores the last project when the app starts and saves every change afterwards.
 * Saving only begins once restoring has finished, so the empty project shown while loading
 * can never overwrite the saved one.
 */
export function useProjectPersistence(repository: ProjectRepository): PersistenceStatus {
  const [status, setStatus] = useState<PersistenceStatus>({ kind: "restoring" });

  useEffect(() => {
    let isActive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;
    let removeVisibilityListener: (() => void) | undefined;

    async function save() {
      timer = undefined;
      const { draft } = useDocumentStore.getState();
      try {
        await repository.save(draft);
        if (isActive) {
          setStatus((previous) => (previous.kind === "saving" ? { kind: "saved" } : previous));
        }
      } catch (error) {
        if (isActive) {
          setStatus({ kind: "save-failed", message: describeFailure(error) });
        }
      }
    }

    function flushPendingSave() {
      if (timer !== undefined) {
        clearTimeout(timer);
        void save();
      }
    }

    async function start() {
      try {
        const saved = await repository.load();
        if (!isActive) {
          return;
        }
        if (saved !== null) {
          useDocumentStore.getState().replaceDraft(saved);
        }
        setStatus({ kind: "saved" });
      } catch (error) {
        if (!isActive) {
          return;
        }
        setStatus({ kind: "restore-failed", message: describeFailure(error) });
      }

      let lastSeenDraft = useDocumentStore.getState().draft;
      unsubscribe = useDocumentStore.subscribe((state) => {
        if (state.draft === lastSeenDraft) {
          return;
        }
        lastSeenDraft = state.draft;
        setStatus({ kind: "saving" });
        clearTimeout(timer);
        timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
      });

      const handleVisibilityChange = () => {
        if (document.visibilityState === "hidden") {
          flushPendingSave();
        }
      };
      document.addEventListener("visibilitychange", handleVisibilityChange);
      removeVisibilityListener = () => {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      };
    }

    void start();

    return () => {
      isActive = false;
      unsubscribe?.();
      removeVisibilityListener?.();
      flushPendingSave();
    };
  }, [repository]);

  return status;
}
