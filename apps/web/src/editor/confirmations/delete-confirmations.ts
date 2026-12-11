import {
  calculateNodeRemovalImpact,
  createEmptyProjectDraft,
  createRemoveEdgesCommand,
  createRemoveNodesCommand,
  createRemoveRequestClassCommand,
  type NodeRemovalImpact,
} from "@scalelab/application";
import type { I18nContextValue } from "../../i18n";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";

/** Text of the confirmation for deleting components, listing what goes with them. */
export function describeNodeDeletion(
  impact: NodeRemovalImpact,
  firstName: string,
  { t, formatList }: Pick<I18nContextValue, "t" | "formatList">,
): { title: string; message: string } {
  const subject =
    impact.nodes === 1
      ? t("confirm.deleteNodes.subjectOne", { name: firstName })
      : t("confirm.deleteNodes.subjectMany", { count: impact.nodes });
  const consequences = [
    impact.connections > 0
      ? t("confirm.deleteNodes.connections", { count: impact.connections })
      : null,
    impact.requestSteps > 0 ? t("confirm.deleteNodes.steps", { count: impact.requestSteps }) : null,
  ].filter((entry) => entry !== null);
  const sentences = [
    subject,
    consequences.length === 0
      ? null
      : t("confirm.deleteNodes.alongside", { items: formatList(consequences) }),
    impact.orphanedNestedNodes > 0
      ? t("confirm.deleteNodes.nested", { count: impact.orphanedNestedNodes })
      : null,
    t("confirm.canUndo"),
  ].filter((sentence) => sentence !== null);
  return {
    title: t(impact.nodes === 1 ? "confirm.deleteNodes.titleOne" : "confirm.deleteNodes.titleMany"),
    message: sentences.join(" "),
  };
}

export function requestDeleteNodes(nodeIds: readonly string[], i18n: I18nContextValue): void {
  const { draft, execute } = useDocumentStore.getState();
  const impact = calculateNodeRemovalImpact(draft, nodeIds);
  if (impact.nodes === 0) {
    return;
  }
  const firstName = draft.architecture.nodes.find((node) => node.id === nodeIds[0])?.name ?? "";
  const { title, message } = describeNodeDeletion(impact, firstName, i18n);
  useUiStore.getState().requestConfirmation({
    title,
    message,
    confirmLabel: i18n.t("confirm.delete"),
    onConfirm: () => {
      execute(createRemoveNodesCommand(nodeIds));
      useUiStore.getState().clearSelection();
    },
  });
}

export function requestDeleteEdge(edgeId: string, { t }: I18nContextValue): void {
  const { execute } = useDocumentStore.getState();
  useUiStore.getState().requestConfirmation({
    title: t("confirm.deleteEdge.title"),
    message: t("confirm.deleteEdge.message"),
    confirmLabel: t("confirm.delete"),
    onConfirm: () => {
      execute(createRemoveEdgesCommand([edgeId]));
      useUiStore.getState().clearSelection();
    },
  });
}

export function requestDeleteRequestClass(classId: string, { t }: I18nContextValue): void {
  const { draft, execute } = useDocumentStore.getState();
  const requestClass = draft.requestClasses.find((candidate) => candidate.id === classId);
  if (requestClass === undefined) {
    return;
  }
  useUiStore.getState().requestConfirmation({
    title: t("confirm.deleteClass.title"),
    message: t("confirm.deleteClass.message", { name: requestClass.name }),
    confirmLabel: t("confirm.delete"),
    onConfirm: () => {
      execute(createRemoveRequestClassCommand(classId));
      useUiStore.getState().selectRequestClass(null);
    },
  });
}

/** True when the project holds anything worth protecting from being replaced. */
export function hasProjectContent(): boolean {
  const { draft } = useDocumentStore.getState();
  return (
    draft.architecture.nodes.length > 0 ||
    draft.requestClasses.length > 0 ||
    draft.workload !== null
  );
}

/** Replaces the project, asking first when there is work that would be lost. */
export function requestReplaceProject(options: {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly replace: () => void;
}): void {
  if (!hasProjectContent()) {
    options.replace();
    return;
  }
  useUiStore.getState().requestConfirmation({
    title: options.title,
    message: options.message,
    confirmLabel: options.confirmLabel,
    onConfirm: options.replace,
  });
}

export function requestNewProject({ t }: I18nContextValue): void {
  requestReplaceProject({
    title: t("confirm.deleteProject.title"),
    message: t("confirm.deleteProject.message"),
    confirmLabel: t("confirm.deleteProject.confirm"),
    replace: () => {
      useDocumentStore.getState().replaceDraft(createEmptyProjectDraft());
      useUiStore.getState().clearSelection();
      useUiStore.getState().selectRequestClass(null);
    },
  });
}
