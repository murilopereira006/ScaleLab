import type { EditorCommand } from "./editor-command";

/** Merges new connection settings into one edge. Other settings are kept. */
export function createUpdateEdgeConnectionCommand(
  edgeId: string,
  connectionPatch: Readonly<Record<string, unknown>>,
): EditorCommand {
  return {
    label: "Edit connection settings",
    coalesceKey: `edge-connection:${edgeId}:${Object.keys(connectionPatch).join(",")}`,
    apply: (draft) => ({
      ...draft,
      architecture: {
        ...draft.architecture,
        edges: draft.architecture.edges.map((edge) =>
          edge.id === edgeId
            ? { ...edge, connection: { ...edge.connection, ...connectionPatch } }
            : edge,
        ),
      },
    }),
  };
}
