import type { NodePosition } from "@scalelab/domain";
import type { EditorCommand } from "./editor-command";

/**
 * Moves nodes to new canvas positions (absolute). Nodes nested in a moved host travel with it,
 * keeping their offset, unless they are given a position of their own. Unknown nodes are ignored.
 */
export function createMoveNodesCommand(
  newPositions: Readonly<Record<string, NodePosition>>,
): EditorCommand {
  return {
    label: "Move nodes",
    apply: (draft) => {
      const { nodePositions } = draft.layout;
      const knownNodeIds = new Set<string>(draft.architecture.nodes.map((node) => node.id));
      const updated: Record<string, NodePosition> = {};

      for (const [nodeId, position] of Object.entries(newPositions)) {
        if (!knownNodeIds.has(nodeId)) {
          continue;
        }
        updated[nodeId] = position;
        const previous = nodePositions[nodeId];
        if (previous === undefined) {
          continue;
        }
        const delta = { x: position.x - previous.x, y: position.y - previous.y };
        for (const node of draft.architecture.nodes) {
          const childPosition = nodePositions[node.id];
          if (node.hostId === nodeId && !(node.id in newPositions) && childPosition !== undefined) {
            updated[node.id] = { x: childPosition.x + delta.x, y: childPosition.y + delta.y };
          }
        }
      }
      return {
        ...draft,
        layout: { ...draft.layout, nodePositions: { ...nodePositions, ...updated } },
      };
    },
  };
}
