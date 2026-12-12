import {
  createAddSystemCommand,
  createRemoveSystemCommand,
  createRenameSystemCommand,
  createSetSystemMembershipCommand,
} from "@scalelab/application";
import { useI18n } from "../../i18n";
import { selectArchitecture, selectExecute, useDocumentStore } from "../state/document-store";
import { selectSelectedNodeIds, useUiStore } from "../state/ui-store";
import { SystemsPanel, type SystemRow } from "./SystemsPanel";

export function SystemsPanelContainer() {
  const { t } = useI18n();
  const architecture = useDocumentStore(selectArchitecture);
  const execute = useDocumentStore(selectExecute);
  const selectedNodeIds = useUiStore(selectSelectedNodeIds);

  const selected = architecture.nodes.filter((node) => selectedNodeIds.includes(node.id));
  const rows: readonly SystemRow[] = architecture.systems.map((system) => {
    const inSystem = selected.filter((node) => node.systemIds.includes(system.id)).length;
    return {
      id: system.id,
      name: system.name,
      memberCount: architecture.nodes.filter((node) => node.systemIds.includes(system.id)).length,
      selection:
        selected.length > 0 && inSystem === selected.length
          ? "all"
          : inSystem > 0
            ? "some"
            : "none",
    };
  });

  return (
    <SystemsPanel
      systems={rows}
      selectedCount={selected.length}
      defaultName={t("systems.defaultName", { n: architecture.systems.length + 1 })}
      onAdd={(name) => {
        execute(createAddSystemCommand(name));
      }}
      onRename={(id, name) => {
        execute(createRenameSystemCommand(id, name));
      }}
      onDelete={(id) => {
        execute(createRemoveSystemCommand(id));
      }}
      onToggle={(id, isMember) => {
        execute(
          createSetSystemMembershipCommand(
            selected.map((node) => node.id),
            id,
            isMember,
          ),
        );
      }}
    />
  );
}
