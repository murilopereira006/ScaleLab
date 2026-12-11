import type { NodePosition } from "@scalelab/domain";
import type { EditorCommand } from "./editor-command";

/** Moves nodes to new canvas positions. Positions of unknown nodes are ignored. */
export function createMoveNodesCommand(
  newPositions: Readonly<Record<string, NodePosition>>,
): EditorCommand {
  return {
    label: "Move nodes",
    apply: (draft) => {
      const knownNodeIds = new Set<string>(draft.architecture.nodes.map((node) => node.id));
      const accepted = Object.entries(newPositions).filter(([nodeId]) => knownNodeIds.has(nodeId));
      return {
        ...draft,
        layout: {
          ...draft.layout,
          nodePositions: { ...draft.layout.nodePositions, ...Object.fromEntries(accepted) },
        },
      };
    },
  };
}
