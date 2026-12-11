import { edgeIdSchema, nodeIdSchema, portIdSchema } from "@scalelab/domain";
import type { ConnectionCandidate } from "./check-connection";
import type { EditorCommand } from "./editor-command";
import { createUniqueId } from "./unique-names";

/** Adds an edge between two ports. Callers should check the connection first. */
export function createAddEdgeCommand(candidate: ConnectionCandidate): EditorCommand {
  return {
    label: "Connect components",
    apply: (draft) => {
      const { edges } = draft.architecture;
      const edge = {
        id: edgeIdSchema.parse(
          createUniqueId(
            "edge",
            edges.map((existing) => existing.id),
          ),
        ),
        sourceNodeId: nodeIdSchema.parse(candidate.sourceNodeId),
        sourcePortId: portIdSchema.parse(candidate.sourcePortId),
        targetNodeId: nodeIdSchema.parse(candidate.targetNodeId),
        targetPortId: portIdSchema.parse(candidate.targetPortId),
      };
      return { ...draft, architecture: { ...draft.architecture, edges: [...edges, edge] } };
    },
  };
}
