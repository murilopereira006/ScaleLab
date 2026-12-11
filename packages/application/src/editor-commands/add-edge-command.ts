import {
  createDefaultEdgeConnection,
  edgeIdSchema,
  nodeIdSchema,
  portIdSchema,
  type PortKind,
} from "@scalelab/domain";
import type { ConnectionCandidate } from "./check-connection";
import type { EditorCommand } from "./editor-command";
import { createUniqueId } from "./unique-names";

interface AddEdgeInput extends ConnectionCandidate {
  /** Kind of the connected ports, which decides the default protocol. */
  readonly portKind: PortKind;
}

/** Adds an edge between two ports. Callers should check the connection first. */
export function createAddEdgeCommand(candidate: AddEdgeInput): EditorCommand {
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
        connection: createDefaultEdgeConnection(candidate.portKind),
      };
      return { ...draft, architecture: { ...draft.architecture, edges: [...edges, edge] } };
    },
  };
}
