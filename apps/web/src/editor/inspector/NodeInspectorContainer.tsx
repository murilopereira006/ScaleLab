import {
  createRenameNodeCommand,
  createUpdateNodeConfigCommand,
  type AnyNodeDefinition,
} from "@scalelab/application";
import type { Node } from "@scalelab/domain";
import { useId } from "react";
import { useI18n } from "../../i18n";
import { selectExecute, useDocumentStore } from "../state/document-store";
import { ComponentDocs } from "./ComponentDocs";
import { ConfigFormContainer } from "./ConfigFormContainer";

interface NodeInspectorContainerProps {
  readonly node: Node;
  readonly definition: AnyNodeDefinition;
}

export function NodeInspectorContainer({ node, definition }: NodeInspectorContainerProps) {
  const { t, tOr } = useI18n();
  const execute = useDocumentStore(selectExecute);
  const nameId = useId();

  return (
    <div className="flex flex-col gap-4 px-4 pb-4 text-sm">
      <div className="flex flex-col gap-1">
        <label htmlFor={nameId} className="text-content-muted">
          {t("nodeInspector.name")}
        </label>
        <input
          id={nameId}
          type="text"
          value={node.name}
          onChange={(event) => {
            if (event.target.value.trim() !== "") {
              execute(createRenameNodeCommand(node.id, event.target.value));
            }
          }}
          className="w-full rounded-sm border border-border bg-surface px-2 py-1 text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        />
        <p className="text-xs text-content-muted">
          {tOr(`component.${definition.type}.name`, definition.displayName)}
        </p>
      </div>
      <ConfigFormContainer
        schema={definition.configSchema}
        values={node.config}
        onValidChange={(key, value) => {
          execute(createUpdateNodeConfigCommand([node.id], { [key]: value }));
        }}
      />
      <ComponentDocs componentType={definition.type} config={node.config} />
    </div>
  );
}
