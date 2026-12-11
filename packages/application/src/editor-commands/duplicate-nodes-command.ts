import {
  edgeIdSchema,
  nodeIdSchema,
  type Edge,
  type Node,
  type NodePosition,
} from "@scalelab/domain";
import type { ProjectDraft } from "../project-draft";
import type { EditorCommand } from "./editor-command";
import { createUniqueId } from "./unique-names";

/** Canvas distance between a node and its copy, so the copy is visible next to the original. */
export const DUPLICATE_OFFSET: NodePosition = { x: 48, y: 48 };

function createCopyName(
  name: string,
  existingNames: ReadonlySet<string>,
  copyWord: string,
): string {
  const first = `${name} (${copyWord})`;
  if (!existingNames.has(first)) {
    return first;
  }
  let counter = 2;
  while (existingNames.has(`${name} (${copyWord} ${counter})`)) {
    counter += 1;
  }
  return `${name} (${copyWord} ${counter})`;
}

/**
 * Copies the selected nodes. Connections between two selected nodes are copied too, and a copy
 * stays nested where its original was: in the copy of the host when the host is duplicated as
 * well, otherwise in the same host as the original.
 */
/** @param copyWord Word placed in the name of a copy, as in "API (copy)". */
export function createDuplicateNodesCommand(
  nodeIds: readonly string[],
  copyWord = "copy",
): EditorCommand {
  return {
    label: nodeIds.length > 1 ? "Duplicate nodes" : "Duplicate node",
    apply: (draft: ProjectDraft) => {
      const selected = new Set(nodeIds);
      const originals = draft.architecture.nodes.filter((node) => selected.has(node.id));
      if (originals.length === 0) {
        return draft;
      }

      const usedIds: string[] = draft.architecture.nodes.map((node) => node.id);
      const usedNames = new Set(draft.architecture.nodes.map((node) => node.name));
      const copyIdByOriginalId = new Map<string, string>();
      for (const original of originals) {
        const copyId = createUniqueId(original.componentType, usedIds);
        usedIds.push(copyId);
        copyIdByOriginalId.set(original.id, copyId);
      }

      const copies: Node[] = originals.map((original) => {
        const copyName = createCopyName(original.name, usedNames, copyWord);
        usedNames.add(copyName);
        const hostCopyId =
          original.hostId === undefined ? undefined : copyIdByOriginalId.get(original.hostId);
        const hostId = hostCopyId ?? original.hostId;
        const withoutHost = Object.fromEntries(
          Object.entries(original).filter(([propertyName]) => propertyName !== "hostId"),
        ) as Node;
        return {
          ...withoutHost,
          id: nodeIdSchema.parse(copyIdByOriginalId.get(original.id)),
          name: copyName,
          ...(hostId === undefined ? {} : { hostId: nodeIdSchema.parse(hostId) }),
        };
      });

      const usedEdgeIds: string[] = draft.architecture.edges.map((edge) => edge.id);
      const edgeCopies: Edge[] = [];
      for (const edge of draft.architecture.edges) {
        const sourceCopyId = copyIdByOriginalId.get(edge.sourceNodeId);
        const targetCopyId = copyIdByOriginalId.get(edge.targetNodeId);
        if (sourceCopyId === undefined || targetCopyId === undefined) {
          continue;
        }
        const edgeId = createUniqueId("edge", usedEdgeIds);
        usedEdgeIds.push(edgeId);
        edgeCopies.push({
          ...edge,
          id: edgeIdSchema.parse(edgeId),
          sourceNodeId: nodeIdSchema.parse(sourceCopyId),
          targetNodeId: nodeIdSchema.parse(targetCopyId),
        });
      }

      const copiedPositions = Object.fromEntries(
        originals.flatMap((original) => {
          const copyId = copyIdByOriginalId.get(original.id);
          const position = draft.layout.nodePositions[original.id];
          return copyId === undefined || position === undefined
            ? []
            : [
                [
                  copyId,
                  { x: position.x + DUPLICATE_OFFSET.x, y: position.y + DUPLICATE_OFFSET.y },
                ] as const,
              ];
        }),
      );

      return {
        ...draft,
        architecture: {
          ...draft.architecture,
          nodes: [...draft.architecture.nodes, ...copies],
          edges: [...draft.architecture.edges, ...edgeCopies],
        },
        layout: {
          ...draft.layout,
          nodePositions: { ...draft.layout.nodePositions, ...copiedPositions },
        },
      };
    },
  };
}
