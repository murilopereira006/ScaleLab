import { createAutoLayoutCommand } from "@scalelab/application";
import { useI18n } from "../../i18n";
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
import { translateHistoryLabel } from "./history-label";

export function EditorToolbarContainer() {
  const i18n = useI18n();
  const execute = useDocumentStore(selectExecute);
  const undoLabel = useDocumentStore(selectUndoLabel);
  const redoLabel = useDocumentStore(selectRedoLabel);
  const requestFitView = useUiStore((state) => state.requestFitView);

  return (
    <EditorToolbar
      canUndo={useDocumentStore(selectCanUndo)}
      canRedo={useDocumentStore(selectCanRedo)}
      undoLabel={undoLabel === null ? null : translateHistoryLabel(undoLabel, i18n)}
      redoLabel={redoLabel === null ? null : translateHistoryLabel(redoLabel, i18n)}
      onUndo={useDocumentStore(selectUndo)}
      onRedo={useDocumentStore(selectRedo)}
      onShowShortcuts={useUiStore((state) => state.openShortcuts)}
      onArrange={() => {
        execute(createAutoLayoutCommand(LAYOUT_METRICS));
        requestFitView();
      }}
    />
  );
}
