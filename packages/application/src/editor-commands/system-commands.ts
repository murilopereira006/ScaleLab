import { systemIdSchema } from "@scalelab/domain";
import type { ProjectDraft } from "../project-draft";
import type { EditorCommand } from "./editor-command";
import { createUniqueId } from "./unique-names";

function withArchitecture(
  draft: ProjectDraft,
  change: Partial<ProjectDraft["architecture"]>,
): ProjectDraft {
  return { ...draft, architecture: { ...draft.architecture, ...change } };
}

/** Creates a logical system with the given name. Its id comes from the systems that exist. */
export function createAddSystemCommand(name: string): EditorCommand {
  return {
    label: "Add system",
    apply: (draft) => {
      const id = systemIdSchema.parse(
        createUniqueId(
          "system",
          draft.architecture.systems.map((system) => system.id),
        ),
      );
      return withArchitecture(draft, {
        systems: [...draft.architecture.systems, { id, name }],
      });
    },
  };
}

export function createRenameSystemCommand(systemId: string, name: string): EditorCommand {
  return {
    label: "Rename system",
    coalesceKey: `rename-system:${systemId}`,
    apply: (draft) =>
      withArchitecture(draft, {
        systems: draft.architecture.systems.map((system) =>
          system.id === systemId ? { ...system, name } : system,
        ),
      }),
  };
}

/** Removes a system and the tag of every node that belonged to it. The nodes stay. */
export function createRemoveSystemCommand(systemId: string): EditorCommand {
  return {
    label: "Delete system",
    apply: (draft) =>
      withArchitecture(draft, {
        systems: draft.architecture.systems.filter((system) => system.id !== systemId),
        nodes: draft.architecture.nodes.map((node) =>
          node.systemIds.includes(systemIdSchema.parse(systemId))
            ? { ...node, systemIds: node.systemIds.filter((id) => id !== systemId) }
            : node,
        ),
      }),
  };
}

/**
 * Puts the given nodes in a system, or takes them out of it. A node may belong to several
 * systems, and a host to many, whatever its place in the physical hierarchy.
 */
export function createSetSystemMembershipCommand(
  nodeIds: readonly string[],
  systemId: string,
  isMember: boolean,
): EditorCommand {
  const targets = new Set(nodeIds);
  return {
    label: isMember ? "Add to system" : "Remove from system",
    apply: (draft) => {
      if (!draft.architecture.systems.some((system) => system.id === systemId)) {
        return draft;
      }
      const id = systemIdSchema.parse(systemId);
      return withArchitecture(draft, {
        nodes: draft.architecture.nodes.map((node) => {
          if (!targets.has(node.id)) {
            return node;
          }
          const without = node.systemIds.filter((entry) => entry !== id);
          return { ...node, systemIds: isMember ? [...without, id] : without };
        }),
      });
    },
  };
}
