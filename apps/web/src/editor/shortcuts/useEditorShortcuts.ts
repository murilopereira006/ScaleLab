import { useEffect, useRef } from "react";
import { useI18n } from "../../i18n";
import { requestDeleteEdge, requestDeleteNodes } from "../confirmations/delete-confirmations";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { isEditableTarget, matchShortcut } from "./match-shortcut";

/** Registers the global editor shortcuts for as long as the component using it is mounted. */
export function useEditorShortcuts(): void {
  const i18n = useI18n();
  // The handler outlives renders, so it reads the current language through a ref.
  const i18nRef = useRef(i18n);
  useEffect(() => {
    i18nRef.current = i18n;
  }, [i18n]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const shortcut = matchShortcut(event);
      if (shortcut === null || isEditableTarget(event.target)) {
        return;
      }
      event.preventDefault();
      if (shortcut === "delete") {
        const { selectedNodeIds, selectedEdgeId } = useUiStore.getState();
        if (selectedNodeIds.length > 0) {
          requestDeleteNodes(selectedNodeIds, i18nRef.current);
        } else if (selectedEdgeId !== null) {
          requestDeleteEdge(selectedEdgeId, i18nRef.current);
        }
        return;
      }
      const { undo, redo } = useDocumentStore.getState();
      if (shortcut === "undo") {
        undo();
      } else {
        redo();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);
}
