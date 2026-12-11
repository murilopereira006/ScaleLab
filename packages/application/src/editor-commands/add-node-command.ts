import { componentTypeIdSchema, nodeIdSchema, type NodePosition } from "@scalelab/domain";
import type { AnyNodeDefinition } from "../component-registry";
import type { EditorCommand } from "./editor-command";
import { createUniqueId, createUniqueName } from "./unique-names";

interface AddNodeInput {
  readonly definition: AnyNodeDefinition;
  readonly position: NodePosition;
  /** Host the new node is nested in, when it is dropped onto one. */
  readonly hostId?: string;
  /** Base of the new node's name, numbered to keep names unique. Defaults to the component name. */
  readonly baseName?: string;
}

/** Adds a node of the given component type, with its default config, at a canvas position. */
export function createAddNodeCommand({
  definition,
  position,
  hostId,
  baseName = definition.displayName,
}: AddNodeInput): EditorCommand {
  return {
    label: `Add ${definition.displayName}`,
    apply: (draft) => {
      const { nodes } = draft.architecture;
      const nodeId = nodeIdSchema.parse(
        createUniqueId(
          definition.type,
          nodes.map((node) => node.id),
        ),
      );
      const node = {
        id: nodeId,
        componentType: componentTypeIdSchema.parse(definition.type),
        name: createUniqueName(
          baseName,
          nodes.map((existing) => existing.name),
        ),
        config: definition.defaultConfig,
        systemIds: [],
        ...(hostId === undefined ? {} : { hostId: nodeIdSchema.parse(hostId) }),
      };
      return {
        ...draft,
        architecture: { ...draft.architecture, nodes: [...nodes, node] },
        layout: {
          ...draft.layout,
          nodePositions: { ...draft.layout.nodePositions, [nodeId]: position },
        },
      };
    },
  };
}
