import { useEffect, useRef } from "react";
import { useI18n } from "../../i18n";
import { requestDeleteEdge, requestDeleteNodes } from "../confirmations/delete-confirmations";
import { duplicateSelection } from "../selection/duplicate-selection";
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
      // While a dialog is open, the page behind it is not the user's to act on.
      const { isShortcutsOpen, pendingConfirmation } = useUiStore.getState();
      if (isShortcutsOpen || pendingConfirmation !== null) {
        return;
      }
      event.preventDefault();
      switch (shortcut) {
        case "duplicate":
          duplicateSelection(i18nRef.current);
          return;
        case "select-all":
          useUiStore
            .getState()
            .selectNodes(useDocumentStore.getState().draft.architecture.nodes.map((n) => n.id));
          return;
        case "clear-selection":
          useUiStore.getState().clearSelection();
          return;
        case "fit-view":
          useUiStore.getState().requestFitView();
          return;
        case "help":
          useUiStore.getState().openShortcuts();
          return;
        case "undo":
        case "redo":
        case "delete":
          break;
      }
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
