import { nodeIdSchema } from "@scalelab/domain";
import type { EditorCommand } from "./editor-command";

/** Nests a node in a host, or takes it out when `hostId` is null. Positions are not touched. */
export function createSetNodeHostCommand(nodeId: string, hostId: string | null): EditorCommand {
  return {
    label: hostId === null ? "Remove node from host" : "Nest node in host",
    apply: (draft) => ({
      ...draft,
      architecture: {
        ...draft.architecture,
        nodes: draft.architecture.nodes.map((node) => {
          if (node.id !== nodeId) {
            return node;
          }
          const withoutHost = Object.fromEntries(
            Object.entries(node).filter(([propertyName]) => propertyName !== "hostId"),
          ) as typeof node;
          return hostId === null
            ? withoutHost
            : { ...withoutHost, hostId: nodeIdSchema.parse(hostId) };
        }),
      },
    }),
  };
}
