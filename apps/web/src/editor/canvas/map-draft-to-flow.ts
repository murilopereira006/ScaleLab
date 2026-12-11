import type { ComponentRegistry } from "@scalelab/application";
import type { Architecture, NodePosition } from "@scalelab/domain";
import type { Edge } from "@xyflow/react";
import type { ArchitectureFlowNode } from "../nodes";
import {
  calculateHostSize,
  calculateNestedOrigin,
  toRelativePosition,
  type Point,
} from "./host-nesting";

const ORIGIN: NodePosition = { x: 0, y: 0 };
const HOST_CATEGORY = "infrastructure";

/**
 * Builds the nodes React Flow draws. Nodes nested in a host become children of its region and
 * get positions relative to it; the document always stores absolute positions.
 * Nodes whose component type is not registered are skipped; validation reports them.
 */
export function mapArchitectureToFlowNodes(
  architecture: Architecture,
  nodePositions: Readonly<Record<string, NodePosition>>,
  registry: ComponentRegistry,
): ArchitectureFlowNode[] {
  const positionOf = (nodeId: string): Point => nodePositions[nodeId] ?? ORIGIN;
  const hostIds = new Set(
    architecture.nodes
      .filter((node) => registry.get(node.componentType)?.category === HOST_CATEGORY)
      .map((node) => node.id),
  );

  const hostNodes: ArchitectureFlowNode[] = [];
  const otherNodes: ArchitectureFlowNode[] = [];

  for (const node of architecture.nodes) {
    const definition = registry.get(node.componentType);
    if (definition === undefined) {
      continue;
    }

    if (hostIds.has(node.id)) {
      const nested = architecture.nodes.filter((candidate) => candidate.hostId === node.id);
      const offsets = nested.map((child) =>
        toRelativePosition(positionOf(child.id), positionOf(node.id)),
      );
      const size = calculateHostSize(offsets);
      hostNodes.push({
        id: node.id,
        type: "host",
        position: positionOf(node.id),
        style: { width: size.width, height: size.height },
        data: { name: node.name, typeLabel: definition.displayName, nestedCount: nested.length },
      });
      continue;
    }

    const hostId = node.hostId !== undefined && hostIds.has(node.hostId) ? node.hostId : null;
    const position =
      hostId === null
        ? positionOf(node.id)
        : toRelativePosition(positionOf(node.id), positionOf(hostId));
    otherNodes.push({
      id: node.id,
      type: "component",
      position,
      ...(hostId === null ? {} : { parentId: hostId }),
      data: {
        name: node.name,
        typeLabel: definition.displayName,
        category: definition.category,
        isSimulatable: definition.isSimulatable,
        ports: definition.ports,
      },
    });
  }

  return [...hostNodes, ...otherNodes];
}

/** Suggested spot for a component added to a host without a drop point. */
export function calculateNestedStartPosition(hostPosition: Point, nestedCount: number): Point {
  const origin = calculateNestedOrigin();
  return {
    x: hostPosition.x + origin.x + (nestedCount % 2) * 240,
    y: hostPosition.y + origin.y + Math.floor(nestedCount / 2) * 220,
  };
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
