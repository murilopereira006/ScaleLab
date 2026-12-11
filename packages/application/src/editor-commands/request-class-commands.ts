import {
  nodeIdSchema,
  requestClassIdSchema,
  type QueryType,
  type RequestClass,
  type RequestStep,
} from "@scalelab/domain";
import type { ProjectDraft } from "../project-draft";
import type { EditorCommand } from "./editor-command";
import { createUniqueId, createUniqueName } from "./unique-names";

const DEFAULT_CLIENT_TIMEOUT_MS = 2000;
const DEFAULT_STEP_CPU_TIME_MS = 1;

type DraftRequestClass = ProjectDraft["requestClasses"][number];

export interface RequestStepPatch {
  readonly nodeId?: string;
  readonly cpuTimeMs?: number;
  readonly diskIops?: number;
  readonly connectionHoldTimeMs?: number;
  /** `null` clears the query type. */
  readonly queryType?: QueryType | null;
}

function updateClass(
  draft: ProjectDraft,
  classId: string,
  update: (requestClass: DraftRequestClass) => DraftRequestClass,
): ProjectDraft {
  return {
    ...draft,
    requestClasses: draft.requestClasses.map((requestClass) =>
      requestClass.id === classId ? update(requestClass) : requestClass,
    ),
  };
}

function patchStep(step: RequestStep, patch: RequestStepPatch): RequestStep {
  const withoutQuery = Object.fromEntries(
    Object.entries(step).filter(([propertyName]) => propertyName !== "queryType"),
  ) as Omit<RequestStep, "queryType">;
  const queryType = patch.queryType === undefined ? step.queryType : patch.queryType;
  return {
    ...withoutQuery,
    ...(patch.nodeId === undefined ? {} : { nodeId: nodeIdSchema.parse(patch.nodeId) }),
    ...(patch.cpuTimeMs === undefined ? {} : { cpuTimeMs: patch.cpuTimeMs }),
    ...(patch.diskIops === undefined ? {} : { diskIops: patch.diskIops }),
    ...(patch.connectionHoldTimeMs === undefined
      ? {}
      : { connectionHoldTimeMs: patch.connectionHoldTimeMs }),
    ...(queryType === undefined || queryType === null ? {} : { queryType }),
  };
}

/** @param baseName Base of the new class's name, numbered to keep names unique. */
export function createAddRequestClassCommand(baseName = "Request class"): EditorCommand {
  return {
    label: "Add request class",
    apply: (draft) => {
      const requestClass: RequestClass = {
        id: requestClassIdSchema.parse(
          createUniqueId(
            "request-class",
            draft.requestClasses.map((existing) => existing.id),
          ),
        ),
        name: createUniqueName(
          baseName,
          draft.requestClasses.map((existing) => existing.name),
        ),
        steps: [],
        clientTimeoutMs: DEFAULT_CLIENT_TIMEOUT_MS,
      };
      return { ...draft, requestClasses: [...draft.requestClasses, requestClass] };
    },
  };
}

export function createUpdateRequestClassCommand(
  classId: string,
  patch: { readonly name?: string; readonly clientTimeoutMs?: number },
): EditorCommand {
  return {
    label: "Edit request class",
    coalesceKey: `request-class:${classId}:${Object.keys(patch).join(",")}`,
    apply: (draft) =>
      updateClass(draft, classId, (requestClass) => ({
        ...requestClass,
        ...(patch.name === undefined ? {} : { name: patch.name }),
        ...(patch.clientTimeoutMs === undefined ? {} : { clientTimeoutMs: patch.clientTimeoutMs }),
      })),
  };
}

export function createAddRequestStepCommand(classId: string, nodeId: string): EditorCommand {
  return {
    label: "Add request step",
    apply: (draft) =>
      updateClass(draft, classId, (requestClass) => ({
        ...requestClass,
        steps: [
          ...requestClass.steps,
          {
            nodeId: nodeIdSchema.parse(nodeId),
            cpuTimeMs: DEFAULT_STEP_CPU_TIME_MS,
            diskIops: 0,
            connectionHoldTimeMs: 0,
          },
        ],
      })),
  };
}

export function createUpdateRequestStepCommand(
  classId: string,
  stepIndex: number,
  patch: RequestStepPatch,
): EditorCommand {
  return {
    label: "Edit request step",
    coalesceKey: `request-step:${classId}:${stepIndex}:${Object.keys(patch).join(",")}`,
    apply: (draft) =>
      updateClass(draft, classId, (requestClass) => ({
        ...requestClass,
        steps: requestClass.steps.map((step, index) =>
          index === stepIndex ? patchStep(step, patch) : step,
        ),
      })),
  };
}

export function createMoveRequestStepCommand(
  classId: string,
  stepIndex: number,
  offset: -1 | 1,
): EditorCommand {
  return {
    label: "Reorder request steps",
    apply: (draft) =>
      updateClass(draft, classId, (requestClass) => {
        const targetIndex = stepIndex + offset;
        const moved = requestClass.steps[stepIndex];
        const displaced = requestClass.steps[targetIndex];
        if (moved === undefined || displaced === undefined) {
          return requestClass;
        }
        return {
          ...requestClass,
          steps: requestClass.steps.map((step, index) => {
            if (index === stepIndex) {
              return displaced;
            }
            return index === targetIndex ? moved : step;
          }),
        };
      }),
  };
}

export function createRemoveRequestStepCommand(classId: string, stepIndex: number): EditorCommand {
  return {
    label: "Remove request step",
    apply: (draft) =>
      updateClass(draft, classId, (requestClass) => ({
        ...requestClass,
        steps: requestClass.steps.filter((_step, index) => index !== stepIndex),
      })),
  };
}
