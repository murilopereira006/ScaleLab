import { componentRegistry } from "../component-registry";
import { selectNodes, useDocumentStore } from "../state/document-store";
import { selectSelectedNodeIds, useUiStore } from "../state/ui-store";
import { NodeInspectorContainer } from "./NodeInspectorContainer";

export function InspectorContainer() {
  const nodes = useDocumentStore(selectNodes);
  const selectedNodeIds = useUiStore(selectSelectedNodeIds);
  const [selectedId] = selectedNodeIds;
  const node = nodes.find((candidate) => candidate.id === selectedId);
  const definition = node === undefined ? undefined : componentRegistry.get(node.componentType);

  if (node === undefined || definition === undefined) {
    return (
      <p className="px-4 pb-4 text-sm text-content-muted">
        Select a component to edit its settings.
      </p>
    );
  }
  return <NodeInspectorContainer key={node.id} node={node} definition={definition} />;
}
