import { createDuplicateNodesCommand } from "@scalelab/application";
import type { I18nContextValue } from "../../i18n";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";

/** Duplicates the selected components and selects the copies. Does nothing with no selection. */
export function duplicateSelection({ t }: Pick<I18nContextValue, "t">): void {
  const { selectedNodeIds, selectNodes } = useUiStore.getState();
  if (selectedNodeIds.length === 0) {
    return;
  }
  const { execute } = useDocumentStore.getState();
  const before = new Set(useDocumentStore.getState().draft.architecture.nodes.map((n) => n.id));
  execute(createDuplicateNodesCommand(selectedNodeIds, t("selection.copyWord")));
  const created = useDocumentStore
    .getState()
    .draft.architecture.nodes.filter((node) => !before.has(node.id))
    .map((node) => node.id);
  selectNodes(created);
}
