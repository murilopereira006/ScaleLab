import { componentRegistry } from "../component-registry";
import { selectArchitecture, useDocumentStore } from "../state/document-store";
import { selectSelectedEdgeId, selectSelectedNodeIds, useUiStore } from "../state/ui-store";
import { EdgeInspectorContainer } from "./EdgeInspectorContainer";
import { NodeInspectorContainer } from "./NodeInspectorContainer";

export function InspectorContainer() {
  const architecture = useDocumentStore(selectArchitecture);
  const [selectedNodeId] = useUiStore(selectSelectedNodeIds);
  const selectedEdgeId = useUiStore(selectSelectedEdgeId);

  const node = architecture.nodes.find((candidate) => candidate.id === selectedNodeId);
  const definition = node === undefined ? undefined : componentRegistry.get(node.componentType);
  if (node !== undefined && definition !== undefined) {
    return <NodeInspectorContainer key={node.id} node={node} definition={definition} />;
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
      />
    );
  }

  return (
    <p className="px-4 pb-4 text-sm text-content-muted">
      Select a component or a connection to edit its settings.
    </p>
  );
}
