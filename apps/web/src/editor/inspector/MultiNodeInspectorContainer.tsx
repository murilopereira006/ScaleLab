import { createUpdateNodeConfigCommand, type AnyNodeDefinition } from "@scalelab/application";
import type { Node } from "@scalelab/domain";
import { useI18n } from "../../i18n";
import { selectExecute, useDocumentStore } from "../state/document-store";
import { ConfigFormContainer } from "./ConfigFormContainer";

interface MultiNodeInspectorContainerProps {
  readonly nodes: readonly Node[];
  /** Present only when every selected node has the same component type. */
  readonly sharedDefinition: AnyNodeDefinition | undefined;
}

/** Edits the settings that selected components of the same type have in common. */
export function MultiNodeInspectorContainer({
  nodes,
  sharedDefinition,
}: MultiNodeInspectorContainerProps) {
  const { t, tOr } = useI18n();
  const execute = useDocumentStore(selectExecute);
  const [first] = nodes;

  if (sharedDefinition === undefined || first === undefined) {
    return <p className="px-4 pb-4 text-sm text-content-muted">{t("multi.differentTypes")}</p>;
  }

  const nodeIds = nodes.map((node) => node.id);
  return (
    <div className="flex flex-col gap-3 px-4 pb-4 text-sm">
      <p className="text-content-muted">
        {t("multi.intro", {
          count: nodes.length,
          type: tOr(`component.${sharedDefinition.type}.name`, sharedDefinition.displayName),
          name: first.name,
        })}
      </p>
      <ConfigFormContainer
        key={nodeIds.join(",")}
        schema={sharedDefinition.configSchema}
        values={first.config}
        onValidChange={(key, value) => {
          execute(createUpdateNodeConfigCommand(nodeIds, { [key]: value }));
        }}
      />
    </div>
  );
}
