import type { EditorCommand } from "./editor-command";

/** Merges new settings into the config of the given nodes. Other settings are kept. */
export function createUpdateNodeConfigCommand(
  nodeIds: readonly string[],
  configPatch: Readonly<Record<string, unknown>>,
): EditorCommand {
  const targets = new Set(nodeIds);
  return {
    label: nodeIds.length > 1 ? "Edit settings of selected nodes" : "Edit node settings",
    coalesceKey: `node-config:${nodeIds.join(",")}:${Object.keys(configPatch).join(",")}`,
    apply: (draft) => ({
      ...draft,
      architecture: {
        ...draft.architecture,
        nodes: draft.architecture.nodes.map((node) =>
          targets.has(node.id) ? { ...node, config: { ...node.config, ...configPatch } } : node,
        ),
      },
    }),
  };
}

export function createRenameNodeCommand(nodeId: string, name: string): EditorCommand {
  return {
    label: "Rename node",
    coalesceKey: `rename-node:${nodeId}`,
    apply: (draft) => ({
      ...draft,
      architecture: {
        ...draft.architecture,
        nodes: draft.architecture.nodes.map((node) =>
          node.id === nodeId ? { ...node, name } : node,
        ),
      },
    }),
  };
}
