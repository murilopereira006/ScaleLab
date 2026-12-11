import { createAutoLayoutCommand } from "@scalelab/application";
import { LAYOUT_METRICS } from "../canvas/layout-metrics";
import {
  selectCanRedo,
  selectCanUndo,
  selectRedo,
  selectRedoLabel,
  selectUndo,
  selectExecute,
  selectUndoLabel,
  useDocumentStore,
} from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { EditorToolbar } from "./EditorToolbar";

export function EditorToolbarContainer() {
  const execute = useDocumentStore(selectExecute);
  const requestFitView = useUiStore((state) => state.requestFitView);

  return (
    <EditorToolbar
      canUndo={useDocumentStore(selectCanUndo)}
      canRedo={useDocumentStore(selectCanRedo)}
      undoLabel={useDocumentStore(selectUndoLabel)}
      redoLabel={useDocumentStore(selectRedoLabel)}
      onUndo={useDocumentStore(selectUndo)}
      onRedo={useDocumentStore(selectRedo)}
      onArrange={() => {
        execute(createAutoLayoutCommand(LAYOUT_METRICS));
        requestFitView();
      }}
    />
  );
}
