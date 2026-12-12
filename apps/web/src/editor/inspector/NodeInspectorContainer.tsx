import {
  checkConnection,
  createAddEdgeCommand,
  createRenameNodeCommand,
  createSetNodeHostCommand,
  createUpdateNodeConfigCommand,
  type AnyNodeDefinition,
} from "@scalelab/application";
import type { Node } from "@scalelab/domain";
import { useId } from "react";
import { translateConnectionRejection, useI18n, type I18nContextValue } from "../../i18n";
import { componentRegistry } from "../component-registry";
import { selectArchitecture, selectExecute, useDocumentStore } from "../state/document-store";
import { NodePlacementControls, type PortOption } from "./NodePlacementControls";
import { ComponentDocs } from "./ComponentDocs";
import { ConfigFormContainer } from "./ConfigFormContainer";

interface NodeInspectorContainerProps {
  readonly node: Node;
  readonly definition: AnyNodeDefinition;
}

/** Category of the components that other components can be placed on. */
const HOST_CATEGORY = "infrastructure";

/** The ports of a component in one direction, named and with what they carry, in words. */
function portOptions(
  definition: AnyNodeDefinition,
  direction: "input" | "output",
  { tOr }: Pick<I18nContextValue, "tOr">,
): PortOption[] {
  return definition.ports
    .filter((port) => port.direction === direction)
    .map((port) => ({
      id: port.id,
      name: tOr(`port.${port.id}`, port.name),
      kind: tOr(`portKind.${port.kind}`, port.kind),
    }));
}

export function NodeInspectorContainer({ node, definition }: NodeInspectorContainerProps) {
  const i18n = useI18n();
  const { t, tOr } = i18n;
  const execute = useDocumentStore(selectExecute);
  const architecture = useDocumentStore(selectArchitecture);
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
      <ComponentDocs componentType={definition.type} config={node.config} />
      <NodePlacementControls
        outputs={portOptions(definition, "output", i18n)}
        targets={architecture.nodes
          .filter((candidate) => candidate.id !== node.id)
          .flatMap((candidate) => {
            const candidateDefinition = componentRegistry.get(candidate.componentType);
            const inputs =
              candidateDefinition === undefined
                ? []
                : portOptions(candidateDefinition, "input", i18n);
            return inputs.length === 0 ? [] : [{ id: candidate.id, name: candidate.name, inputs }];
          })}
        hosts={
          definition.category === HOST_CATEGORY
            ? []
            : architecture.nodes
                .filter(
                  (candidate) =>
                    componentRegistry.get(candidate.componentType)?.category === HOST_CATEGORY,
                )
                .map((host) => ({ id: host.id, name: host.name }))
        }
        currentHostId={node.hostId ?? null}
        onSetHost={(hostId) => {
          execute(createSetNodeHostCommand(node.id, hostId));
        }}
        onConnect={(sourcePortId, targetNodeId, targetPortId) => {
          const { architecture: current } = useDocumentStore.getState().draft;
          const result = checkConnection(current, componentRegistry, {
            sourceNodeId: node.id,
            sourcePortId,
            targetNodeId,
            targetPortId,
          });
          if (!result.isValid) {
            return translateConnectionRejection(result, i18n);
          }
          execute(
            createAddEdgeCommand({
              sourceNodeId: node.id,
              sourcePortId,
              targetNodeId,
              targetPortId,
              portKind: result.portKind,
            }),
          );
          return null;
        }}
      />
      <ConfigFormContainer
        schema={definition.configSchema}
        values={node.config}
        onValidChange={(key, value) => {
          execute(createUpdateNodeConfigCommand([node.id], { [key]: value }));
        }}
      />
    </div>
  );
}
