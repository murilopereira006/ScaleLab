import type { ComponentRegistry } from "@scalelab/application";
import type { Architecture, NodePosition } from "@scalelab/domain";
import type { Edge } from "@xyflow/react";
import type { ComponentFlowNode } from "../nodes/component-node.types";

const ORIGIN: NodePosition = { x: 0, y: 0 };

/** Nodes whose component type is not registered are skipped; validation reports them. */
export function mapArchitectureToFlowNodes(
  architecture: Architecture,
  nodePositions: Readonly<Record<string, NodePosition>>,
  registry: ComponentRegistry,
): ComponentFlowNode[] {
  return architecture.nodes.flatMap((node) => {
    const definition = registry.get(node.componentType);
    if (definition === undefined) {
      return [];
    }
    return [
      {
        id: node.id,
        type: "component" as const,
        position: nodePositions[node.id] ?? ORIGIN,
        data: {
          name: node.name,
          typeLabel: definition.displayName,
          category: definition.category,
          isSimulatable: definition.isSimulatable,
          ports: definition.ports,
        },
      },
    ];
  });
}

export function mapArchitectureToFlowEdges(architecture: Architecture): Edge[] {
  return architecture.edges.map((edge) => ({
    id: edge.id,
    source: edge.sourceNodeId,
    sourceHandle: edge.sourcePortId,
    target: edge.targetNodeId,
    targetHandle: edge.targetPortId,
    label: `${edge.connection.protocol} · ${edge.connection.latencyMs} ms`,
  }));
}
