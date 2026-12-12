import { duplicateSelection } from "../selection/duplicate-selection";
import { requestDeleteNodes } from "../confirmations/delete-confirmations";
import { useI18n } from "../../i18n";
import { componentRegistry } from "../component-registry";
import { selectArchitecture, useDocumentStore } from "../state/document-store";
import { selectSelectedEdgeId, selectSelectedNodeIds, useUiStore } from "../state/ui-store";
import { EdgeInspectorContainer } from "./EdgeInspectorContainer";
import { MultiNodeInspectorContainer } from "./MultiNodeInspectorContainer";
import { NodeInspectorContainer } from "./NodeInspectorContainer";
import { SelectionActions } from "./SelectionActions";

export function InspectorContainer() {
  const i18n = useI18n();
  const architecture = useDocumentStore(selectArchitecture);
  const selectedNodeIds = useUiStore(selectSelectedNodeIds);
  const selectedEdgeId = useUiStore(selectSelectedEdgeId);

  const selectedNodes = architecture.nodes.filter((node) => selectedNodeIds.includes(node.id));
  const [firstNode] = selectedNodes;

  if (firstNode !== undefined) {
    const definition = componentRegistry.get(firstNode.componentType);
    const sharedDefinition = selectedNodes.every(
      (node) => node.componentType === firstNode.componentType,
    )
      ? definition
      : undefined;

    return (
      <>
        <SelectionActions
          selectedCount={selectedNodes.length}
          onDuplicate={() => {
            duplicateSelection(i18n);
          }}
          onDelete={() => {
            requestDeleteNodes(
              selectedNodes.map((node) => node.id),
              i18n,
            );
          }}
        />
        {selectedNodes.length === 1 && definition !== undefined ? (
          <NodeInspectorContainer key={firstNode.id} node={firstNode} definition={definition} />
        ) : (
          <MultiNodeInspectorContainer nodes={selectedNodes} sharedDefinition={sharedDefinition} />
        )}
      </>
    );
  }

  const edge = architecture.edges.find((candidate) => candidate.id === selectedEdgeId);
  if (edge !== undefined) {
    const nameOf = (nodeId: string) =>
      architecture.nodes.find((candidate) => candidate.id === nodeId)?.name ?? nodeId;
    return (
      <EdgeInspectorContainer
        key={edge.id}
        edge={edge}
        sourceName={nameOf(edge.sourceNodeId)}
        targetName={nameOf(edge.targetNodeId)}
        leavesBalancer={
          architecture.nodes.find((candidate) => candidate.id === edge.sourceNodeId)
            ?.componentType === "load-balancer"
        }
      />
    );
  }

  return <p className="px-4 pb-4 text-sm text-content-muted">{i18n.t("inspector.empty")}</p>;
}
