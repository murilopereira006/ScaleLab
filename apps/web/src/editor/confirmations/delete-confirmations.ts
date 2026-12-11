import {
  calculateNodeRemovalImpact,
  createEmptyProjectDraft,
  createRemoveEdgesCommand,
  createRemoveNodesCommand,
  createRemoveRequestClassCommand,
  type NodeRemovalImpact,
} from "@scalelab/application";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** Text of the confirmation for deleting components, listing what goes with them. */
export function describeNodeDeletion(
  impact: NodeRemovalImpact,
  firstName: string,
): { title: string; message: string } {
  const subject =
    impact.nodes === 1 ? `"${firstName}"` : plural(impact.nodes, "component", "components");
  const consequences = [
    impact.connections > 0 ? plural(impact.connections, "connection", "connections") : null,
    impact.requestSteps > 0 ? plural(impact.requestSteps, "request step", "request steps") : null,
  ].filter((entry) => entry !== null);
  const alongside =
    consequences.length === 0 ? "" : ` This also removes ${consequences.join(" and ")}.`;
  const nested =
    impact.orphanedNestedNodes > 0
      ? ` ${plural(impact.orphanedNestedNodes, "nested component stays", "nested components stay")} on the canvas, outside the server.`
      : "";
  return {
    title: impact.nodes === 1 ? "Delete component?" : "Delete components?",
    message: `${subject} will be deleted.${alongside}${nested} You can undo this.`,
  };
}

export function requestDeleteNodes(nodeIds: readonly string[]): void {
  const { draft, execute } = useDocumentStore.getState();
  const impact = calculateNodeRemovalImpact(draft, nodeIds);
  if (impact.nodes === 0) {
    return;
  }
  const firstName =
    draft.architecture.nodes.find((node) => node.id === nodeIds[0])?.name ?? "This component";
  const { title, message } = describeNodeDeletion(impact, firstName);
  useUiStore.getState().requestConfirmation({
    title,
    message,
    confirmLabel: "Delete",
    onConfirm: () => {
      execute(createRemoveNodesCommand(nodeIds));
      useUiStore.getState().clearSelection();
    },
  });
}

export function requestDeleteEdge(edgeId: string): void {
  const { execute } = useDocumentStore.getState();
  useUiStore.getState().requestConfirmation({
    title: "Delete connection?",
    message: "The connection will be deleted. You can undo this.",
    confirmLabel: "Delete",
    onConfirm: () => {
      execute(createRemoveEdgesCommand([edgeId]));
      useUiStore.getState().clearSelection();
    },
  });
}

export function requestDeleteRequestClass(classId: string): void {
  const { draft, execute } = useDocumentStore.getState();
  const requestClass = draft.requestClasses.find((candidate) => candidate.id === classId);
  if (requestClass === undefined) {
    return;
  }
  useUiStore.getState().requestConfirmation({
    title: "Delete request class?",
    message: `"${requestClass.name}" and its path will be deleted, and it will leave the workload mix. You can undo this.`,
    confirmLabel: "Delete",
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

export function requestNewProject(): void {
  requestReplaceProject({
    title: "Delete this project?",
    message:
      "The current project will be deleted from this browser and a new empty one will start. Export it first if you want to keep a copy. This cannot be undone.",
    confirmLabel: "Delete project",
    replace: () => {
      useDocumentStore.getState().replaceDraft(createEmptyProjectDraft());
      useUiStore.getState().clearSelection();
      useUiStore.getState().selectRequestClass(null);
    },
  });
}
