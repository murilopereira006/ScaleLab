import {
  createAddRequestClassCommand,
  createAddRequestStepCommand,
  createMoveRequestStepCommand,
  createRemoveRequestStepCommand,
  createUpdateRequestClassCommand,
  createUpdateRequestStepCommand,
  validateRequestClassPaths,
  type ProjectDraft,
} from "@scalelab/application";
import { requestClassSchema } from "@scalelab/domain";
import { useMemo } from "react";
import { translateIssue, useI18n, type I18nContextValue } from "../../i18n";
import { requestDeleteRequestClass } from "../confirmations/delete-confirmations";
import { componentRegistry } from "../component-registry";
import { selectDraft, selectExecute, useDocumentStore } from "../state/document-store";
import { selectSelectedRequestClassId, useUiStore } from "../state/ui-store";
import {
  RequestClassEditor,
  type NodeOption,
  type RequestClassView,
  type StepChange,
} from "./RequestClassEditor";

/** Messages from path validation for one class, split into class level and per step. */
function collectIssues(draft: ProjectDraft, classId: string, i18n: I18nContextValue) {
  const classIndex = draft.requestClasses.findIndex((requestClass) => requestClass.id === classId);
  const requestClass = draft.requestClasses[classIndex];
  const classLevel: string[] = [];
  const perStep = new Map<number, string[]>();
  if (requestClass === undefined) {
    return { classLevel, perStep };
  }

  if (requestClass.steps.length === 0) {
    classLevel.push(i18n.t("requestClass.noSteps"));
    return { classLevel, perStep };
  }
  // The path check expects a complete class; this one has at least one step here.
  const parsed = requestClassSchema.safeParse(requestClass);
  if (!parsed.success) {
    classLevel.push(i18n.t("requestClass.incomplete"));
    return { classLevel, perStep };
  }
  const issues = validateRequestClassPaths(draft.architecture, [parsed.data], componentRegistry);
  for (const issue of issues) {
    const [, , , stepIndex] = issue.path;
    const message = translateIssue(issue, i18n);
    if (typeof stepIndex === "number") {
      perStep.set(stepIndex, [...(perStep.get(stepIndex) ?? []), message]);
    } else {
      classLevel.push(message);
    }
  }
  return { classLevel, perStep };
}

export function RequestClassEditorContainer() {
  const i18n = useI18n();
  const draft = useDocumentStore(selectDraft);
  const execute = useDocumentStore(selectExecute);
  const chosenClassId = useUiStore(selectSelectedRequestClassId);
  const setChosenClassId = useUiStore((state) => state.selectRequestClass);

  const { architecture, requestClasses } = draft;
  const selectedClass =
    requestClasses.find((requestClass) => requestClass.id === chosenClassId) ??
    requestClasses[0] ??
    null;

  const nodeOptions = useMemo<readonly NodeOption[]>(
    () =>
      architecture.nodes
        .filter((node) => componentRegistry.get(node.componentType)?.category !== "infrastructure")
        .map((node) => ({ id: node.id, name: node.name })),
    [architecture.nodes],
  );

  const view = useMemo<RequestClassView | null>(() => {
    if (selectedClass === null) {
      return null;
    }
    const { classLevel, perStep } = collectIssues(draft, selectedClass.id, i18n);
    return {
      name: selectedClass.name,
      clientTimeoutMs: selectedClass.clientTimeoutMs,
      issues: classLevel,
      steps: selectedClass.steps.map((step, index) => {
        const node = architecture.nodes.find((candidate) => candidate.id === step.nodeId);
        const ports =
          node === undefined ? [] : (componentRegistry.get(node.componentType)?.ports ?? []);
        return {
          nodeId: step.nodeId,
          nodeName: node?.name ?? i18n.t("requestClass.missingNode", { id: step.nodeId }),
          cpuTimeMs: step.cpuTimeMs,
          diskIops: step.diskIops,
          connectionHoldTimeMs: step.connectionHoldTimeMs,
          queryType: step.queryType ?? null,
          canIssueQueries: ports.some((port) => port.direction === "input" && port.kind === "sql"),
          issues: perStep.get(index) ?? [],
        };
      }),
    };
  }, [draft, selectedClass, architecture.nodes, i18n]);

  return (
    <RequestClassEditor
      classes={requestClasses.map(({ id, name }) => ({ id, name }))}
      selectedClassId={selectedClass?.id ?? null}
      selectedClass={view}
      nodeOptions={nodeOptions}
      onSelectClass={setChosenClassId}
      onAddClass={() => {
        execute(createAddRequestClassCommand(i18n.t("requestClass.defaultName")));
        const added = useDocumentStore.getState().draft.requestClasses.at(-1);
        setChosenClassId(added?.id ?? null);
      }}
      onDeleteClass={() => {
        if (selectedClass !== null) {
          requestDeleteRequestClass(selectedClass.id, i18n);
        }
      }}
      onRenameClass={(name) => {
        if (selectedClass !== null) {
          execute(createUpdateRequestClassCommand(selectedClass.id, { name }));
        }
      }}
      onTimeoutChange={(clientTimeoutMs) => {
        if (selectedClass !== null) {
          execute(createUpdateRequestClassCommand(selectedClass.id, { clientTimeoutMs }));
        }
      }}
      onAddStep={(nodeId) => {
        if (selectedClass !== null) {
          execute(createAddRequestStepCommand(selectedClass.id, nodeId));
        }
      }}
      onStepChange={(stepIndex, change: StepChange) => {
        if (selectedClass !== null) {
          execute(createUpdateRequestStepCommand(selectedClass.id, stepIndex, change));
        }
      }}
      onMoveStep={(stepIndex, offset) => {
        if (selectedClass !== null) {
          execute(createMoveRequestStepCommand(selectedClass.id, stepIndex, offset));
        }
      }}
      onRemoveStep={(stepIndex) => {
        if (selectedClass !== null) {
          execute(createRemoveRequestStepCommand(selectedClass.id, stepIndex));
        }
      }}
    />
  );
}
