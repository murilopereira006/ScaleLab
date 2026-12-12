import { ValidationError, type PortKind, type ValidationIssue } from "@scalelab/domain";
import { componentTypeIdSchema, nodeIdSchema, type NodePosition } from "@scalelab/domain";
import { createAddEdgeCommand } from "../editor-commands/add-edge-command";
import { composeCommands } from "../editor-commands/compose-commands";
import type { EditorCommand } from "../editor-commands/editor-command";
import { createUpdateEdgeConnectionCommand } from "../editor-commands/update-edge-connection-command";
import { createUpdateNodeConfigCommand } from "../editor-commands/update-node-commands";
import type { ProjectDraft } from "../project-draft";

/** One change a recommendation makes to the project. */
export type GraphPatchOperation =
  | {
      readonly op: "update-node-config";
      readonly nodeId: string;
      /** Settings to change; the others are kept. */
      readonly config: Readonly<Record<string, unknown>>;
    }
  | {
      readonly op: "update-edge-connection";
      readonly edgeId: string;
      readonly connection: Readonly<Record<string, unknown>>;
    }
  | {
      readonly op: "add-node";
      /** The id the node gets; it must not exist. Later operations refer to it. */
      readonly nodeId: string;
      readonly componentType: string;
      readonly name: string;
      readonly config: Readonly<Record<string, unknown>>;
      /** The node is put next to this one on the canvas. */
      readonly placeNear?: string;
    }
  | {
      readonly op: "add-edge";
      readonly sourceNodeId: string;
      readonly sourcePortId: string;
      readonly targetNodeId: string;
      readonly targetPortId: string;
      /** The kind of the ports, which decides the default settings of the connection. */
      readonly portKind: PortKind;
    }
  | {
      readonly op: "insert-request-step";
      readonly requestClassId: string;
      /** Position in the path the step is put at; the steps from there on move one place. */
      readonly atIndex: number;
      readonly step: {
        readonly nodeId: string;
        readonly cpuTimeMs: number;
      };
    };

/**
 * A change to the architecture, as data: what to set, add and connect. It is applied through the
 * commands of the editor, so it is one step in the history that can be undone, and it can be
 * applied to a copy of the project to see what it would do before it is done.
 */
export interface GraphPatch {
  readonly id: string;
  /** What it does, in a few words (the history shows it). */
  readonly label: string;
  readonly operations: readonly GraphPatchOperation[];
}

/** Space between a node added by a patch and the one it is put near, on the canvas. */
const PLACEMENT_OFFSET = 160;

/** What is wrong with applying a patch to a project, or nothing when it can be applied. */
export function validateGraphPatch(
  draft: ProjectDraft,
  patch: GraphPatch,
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const nodeIds = new Set<string>(draft.architecture.nodes.map((node) => node.id));
  const edgeIds = new Set<string>(draft.architecture.edges.map((edge) => edge.id));
  const stepCounts = new Map(
    draft.requestClasses.map((requestClass) => [
      requestClass.id as string,
      requestClass.steps.length,
    ]),
  );
  const problem = (index: number, code: string, message: string) =>
    issues.push({ code, message, path: ["operations", index] });

  patch.operations.forEach((operation, index) => {
    switch (operation.op) {
      case "update-node-config":
        if (!nodeIds.has(operation.nodeId)) {
          problem(index, "PATCH_UNKNOWN_NODE", `Unknown node "${operation.nodeId}".`);
        }
        break;
      case "update-edge-connection":
        if (!edgeIds.has(operation.edgeId)) {
          problem(index, "PATCH_UNKNOWN_EDGE", `Unknown connection "${operation.edgeId}".`);
        }
        break;
      case "add-node":
        if (nodeIds.has(operation.nodeId)) {
          problem(index, "PATCH_NODE_EXISTS", `The node "${operation.nodeId}" already exists.`);
        }
        if (operation.placeNear !== undefined && !nodeIds.has(operation.placeNear)) {
          problem(index, "PATCH_UNKNOWN_NODE", `Unknown node "${operation.placeNear}".`);
        }
        nodeIds.add(operation.nodeId);
        break;
      case "add-edge":
        for (const nodeId of [operation.sourceNodeId, operation.targetNodeId]) {
          if (!nodeIds.has(nodeId)) {
            problem(index, "PATCH_UNKNOWN_NODE", `Unknown node "${nodeId}".`);
          }
        }
        break;
      case "insert-request-step": {
        const count = stepCounts.get(operation.requestClassId);
        if (count === undefined) {
          problem(
            index,
            "PATCH_UNKNOWN_CLASS",
            `Unknown request class "${operation.requestClassId}".`,
          );
        } else if (
          !Number.isInteger(operation.atIndex) ||
          operation.atIndex < 0 ||
          operation.atIndex > count
        ) {
          problem(
            index,
            "PATCH_BAD_STEP_INDEX",
            `There is no place ${String(operation.atIndex)} in the path.`,
          );
        } else {
          stepCounts.set(operation.requestClassId, count + 1);
        }
        if (!nodeIds.has(operation.step.nodeId)) {
          problem(index, "PATCH_UNKNOWN_NODE", `Unknown node "${operation.step.nodeId}".`);
        }
        break;
      }
    }
  });
  return issues;
}

function commandOf(operation: GraphPatchOperation): EditorCommand {
  switch (operation.op) {
    case "update-node-config":
      return createUpdateNodeConfigCommand([operation.nodeId], operation.config);
    case "update-edge-connection":
      return createUpdateEdgeConnectionCommand(operation.edgeId, operation.connection);
    case "add-edge":
      return createAddEdgeCommand(operation);
    case "add-node":
      return {
        label: `Add ${operation.name}`,
        apply: (draft) => {
          const near: NodePosition = draft.layout.nodePositions[operation.placeNear ?? ""] ?? {
            x: 0,
            y: 0,
          };
          return {
            ...draft,
            architecture: {
              ...draft.architecture,
              nodes: [
                ...draft.architecture.nodes,
                {
                  id: nodeIdSchema.parse(operation.nodeId),
                  componentType: componentTypeIdSchema.parse(operation.componentType),
                  name: operation.name,
                  config: operation.config,
                  systemIds: [],
                },
              ],
            },
            layout: {
              ...draft.layout,
              nodePositions: {
                ...draft.layout.nodePositions,
                [operation.nodeId]: { x: near.x + PLACEMENT_OFFSET, y: near.y + PLACEMENT_OFFSET },
              },
            },
          };
        },
      };
    case "insert-request-step":
      return {
        label: "Add request step",
        apply: (draft) => ({
          ...draft,
          requestClasses: draft.requestClasses.map((requestClass) =>
            requestClass.id === operation.requestClassId
              ? {
                  ...requestClass,
                  steps: [
                    ...requestClass.steps.slice(0, operation.atIndex),
                    {
                      nodeId: nodeIdSchema.parse(operation.step.nodeId),
                      cpuTimeMs: operation.step.cpuTimeMs,
                      diskIops: 0,
                      connectionHoldTimeMs: 0,
                    },
                    ...requestClass.steps.slice(operation.atIndex),
                  ],
                }
              : requestClass,
          ),
        }),
      };
  }
}

/**
 * The patch as one command of the editor. Applying it to a project it does not fit throws a
 * `ValidationError` that says why: check it first with {@link validateGraphPatch}.
 */
export function createApplyGraphPatchCommand(patch: GraphPatch): EditorCommand {
  const commands = patch.operations.map(commandOf);
  return {
    label: patch.label,
    apply: (draft) => {
      const issues = validateGraphPatch(draft, patch);
      if (issues.length > 0) {
        throw new ValidationError("The patch does not fit the project", [...issues]);
      }
      return composeCommands(patch.label, commands).apply(draft);
    },
  };
}
