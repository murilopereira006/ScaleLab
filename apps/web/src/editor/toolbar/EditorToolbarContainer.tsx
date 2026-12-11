import {
  selectCanRedo,
  selectCanUndo,
  selectRedo,
  selectRedoLabel,
  selectUndo,
  selectUndoLabel,
  useDocumentStore,
} from "../state/document-store";
import { EditorToolbar } from "./EditorToolbar";

export function EditorToolbarContainer() {
  return (
    <EditorToolbar
      canUndo={useDocumentStore(selectCanUndo)}
      canRedo={useDocumentStore(selectCanRedo)}
      undoLabel={useDocumentStore(selectUndoLabel)}
      redoLabel={useDocumentStore(selectRedoLabel)}
      onUndo={useDocumentStore(selectUndo)}
      onRedo={useDocumentStore(selectRedo)}
    />
  );
}
