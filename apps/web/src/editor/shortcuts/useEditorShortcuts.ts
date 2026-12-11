import { useEffect } from "react";
import { requestDeleteEdge, requestDeleteNodes } from "../confirmations/delete-confirmations";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { isEditableTarget, matchShortcut } from "./match-shortcut";

/** Registers the global editor shortcuts for as long as the component using it is mounted. */
export function useEditorShortcuts(): void {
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
          requestDeleteNodes(selectedNodeIds);
        } else if (selectedEdgeId !== null) {
          requestDeleteEdge(selectedEdgeId);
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
