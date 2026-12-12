import type { ProjectDraft } from "../project-draft";
import type { EditorCommand } from "./editor-command";

export interface NodeRemovalImpact {
  readonly nodes: number;
  /** Connections that touch a removed node and are removed with it. */
  readonly connections: number;
  /** Steps of request classes that run on a removed node. */
  readonly requestSteps: number;
  /** Nodes that stay but lose their host because the host is removed. */
  readonly orphanedNestedNodes: number;
}

/** What removing the given nodes takes along, so the user can be told before confirming. */
export function calculateNodeRemovalImpact(
  draft: ProjectDraft,
  nodeIds: readonly string[],
): NodeRemovalImpact {
  const removed = new Set(nodeIds);
  const existing = draft.architecture.nodes.filter((node) => removed.has(node.id));
  return {
    nodes: existing.length,
    connections: draft.architecture.edges.filter(
      (edge) => removed.has(edge.sourceNodeId) || removed.has(edge.targetNodeId),
    ).length,
    requestSteps: draft.requestClasses.reduce(
      (total, requestClass) =>
        total + requestClass.steps.filter((step) => removed.has(step.nodeId)).length,
      0,
    ),
    orphanedNestedNodes: draft.architecture.nodes.filter(
      (node) => !removed.has(node.id) && node.hostId !== undefined && removed.has(node.hostId),
    ).length,
  };
}

/**
 * Removes nodes and everything that refers to them: their connections, position, the request
 * steps and interventions that target them. Nodes nested in a removed host stay, un-nested.
 */
export function createRemoveNodesCommand(nodeIds: readonly string[]): EditorCommand {
  const removed = new Set(nodeIds);
  return {
    label: removed.size > 1 ? "Delete nodes" : "Delete node",
    apply: (draft) => {
      if (!draft.architecture.nodes.some((node) => removed.has(node.id))) {
        return draft;
      }
      const remainingPositions = Object.fromEntries(
        Object.entries(draft.layout.nodePositions).filter(([nodeId]) => !removed.has(nodeId)),
      );
      return {
        ...draft,
        architecture: {
          ...draft.architecture,
          nodes: draft.architecture.nodes
            .filter((node) => !removed.has(node.id))
            .map((node) => {
              if (node.hostId === undefined || !removed.has(node.hostId)) {
                return node;
              }
              return Object.fromEntries(
                Object.entries(node).filter(([propertyName]) => propertyName !== "hostId"),
              ) as typeof node;
            }),
          edges: draft.architecture.edges.filter(
            (edge) => !removed.has(edge.sourceNodeId) && !removed.has(edge.targetNodeId),
          ),
        },
        requestClasses: draft.requestClasses.map((requestClass) => ({
          ...requestClass,
          steps: requestClass.steps.filter((step) => !removed.has(step.nodeId)),
        })),
        interventions: draft.interventions.filter((intervention) => {
          const action = intervention.action;
          // A cache added during the run goes with the node it stands after or before.
          return (
            !removed.has(action.nodeId) &&
            (action.kind !== "add-cache" ||
              (!removed.has(action.afterNodeId) && !removed.has(action.beforeNodeId)))
          );
        }),
        layout: { ...draft.layout, nodePositions: remainingPositions },
      };
    },
  };
}

export function createRemoveEdgesCommand(edgeIds: readonly string[]): EditorCommand {
  const removed = new Set(edgeIds);
  return {
    label: removed.size > 1 ? "Delete connections" : "Delete connection",
    apply: (draft) => ({
      ...draft,
      architecture: {
        ...draft.architecture,
        edges: draft.architecture.edges.filter((edge) => !removed.has(edge.id)),
      },
    }),
  };
}

/** Removes a request class and its share of the workload mix. */
export function createRemoveRequestClassCommand(classId: string): EditorCommand {
  return {
    label: "Delete request class",
    apply: (draft) => ({
      ...draft,
      requestClasses: draft.requestClasses.filter((requestClass) => requestClass.id !== classId),
      workload:
        draft.workload === null
          ? null
          : {
              ...draft.workload,
              classMix: draft.workload.classMix.filter((share) => share.requestClassId !== classId),
            },
    }),
  };
}
