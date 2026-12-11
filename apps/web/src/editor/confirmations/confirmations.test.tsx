import {
  EMPTY_HISTORY,
  createAddEdgeCommand,
  createAddNodeCommand,
  createAddRequestClassCommand,
  createEmptyProjectDraft,
} from "@scalelab/application";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18nContextValue } from "../../i18n";
import { componentRegistry } from "../component-registry";
import { InspectorContainer } from "../inspector/InspectorContainer";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConfirmDialogContainer } from "./ConfirmDialogContainer";
import {
  describeNodeDeletion,
  requestDeleteRequestClass,
  requestNewProject,
} from "./delete-confirmations";

const english = createI18nContextValue("en");

function addNode(type: string) {
  const definition = componentRegistry.list().find((candidate) => candidate.type === type);
  if (definition === undefined) {
    throw new Error(`${type} missing`);
  }
  useDocumentStore
    .getState()
    .execute(createAddNodeCommand({ definition, position: { x: 0, y: 0 } }));
}

beforeEach(() => {
  useDocumentStore.setState({ draft: createEmptyProjectDraft(), history: EMPTY_HISTORY });
  useUiStore.setState({
    selectedNodeIds: [],
    selectedEdgeId: null,
    pendingConfirmation: null,
    selectedRequestClassId: null,
  });
});

describe("ConfirmDialog", () => {
  const confirmation = {
    title: "Delete it?",
    message: "It is gone for good.",
    confirmLabel: "Delete",
    onConfirm: vi.fn(),
  };

  it("describes what will happen and offers both choices", () => {
    render(<ConfirmDialog confirmation={confirmation} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByRole("alertdialog", { name: "Delete it?" })).toBeDefined();
    expect(screen.getByText("It is gone for good.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Delete" })).toBeDefined();
  });

  it("starts with the safe choice focused", () => {
    render(<ConfirmDialog confirmation={confirmation} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  });

  it("reports the choice, and Escape cancels", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog confirmation={confirmation} onConfirm={onConfirm} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent(screen.getByRole("alertdialog"), new Event("cancel", { cancelable: true }));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe("describeNodeDeletion", () => {
  it("names a single component and lists what goes with it", () => {
    const { title, message } = describeNodeDeletion(
      { nodes: 1, connections: 2, requestSteps: 1, orphanedNestedNodes: 0 },
      "API",
      english,
    );

    expect(title).toBe("Delete component?");
    expect(message).toBe(
      '"API" will be deleted. This also removes 2 connections and 1 request step. You can undo this.',
    );
  });

  it("counts several components and warns about nested ones", () => {
    const { title, message } = describeNodeDeletion(
      { nodes: 3, connections: 0, requestSteps: 0, orphanedNestedNodes: 2 },
      "Server",
      english,
    );

    expect(title).toBe("Delete components?");
    expect(message).toContain("3 components will be deleted.");
    expect(message).toContain("2 nested components stay on the canvas");
  });
});

describe("deleting through the interface", () => {
  it("asks before deleting the selected component and only deletes after confirmation", () => {
    addNode("cache");
    useUiStore.getState().selectNodes(["cache-1"]);
    render(
      <>
        <InspectorContainer />
        <ConfirmDialogContainer />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(useDocumentStore.getState().draft.architecture.nodes).toHaveLength(1);

    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );

    expect(useDocumentStore.getState().draft.architecture.nodes).toHaveLength(0);
    expect(useUiStore.getState().selectedNodeIds).toEqual([]);
  });

  it("keeps the component when the user cancels", () => {
    addNode("cache");
    useUiStore.getState().selectNodes(["cache-1"]);
    render(
      <>
        <InspectorContainer />
        <ConfirmDialogContainer />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(useDocumentStore.getState().draft.architecture.nodes).toHaveLength(1);
    expect(useUiStore.getState().pendingConfirmation).toBeNull();
  });

  it("asks before deleting a connection", () => {
    addNode("application-server");
    addNode("sql-database");
    useDocumentStore.getState().execute(
      createAddEdgeCommand({
        sourceNodeId: "application-server-1",
        sourcePortId: "queries",
        targetNodeId: "sql-database-1",
        targetPortId: "queries",
        portKind: "sql",
      }),
    );
    useUiStore.getState().selectEdge("edge-1");
    render(
      <>
        <InspectorContainer />
        <ConfirmDialogContainer />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete connection" }));
    expect(useDocumentStore.getState().draft.architecture.edges).toHaveLength(1);
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );

    expect(useDocumentStore.getState().draft.architecture.edges).toHaveLength(0);
  });

  it("asks before deleting a request class and takes it out of the workload", () => {
    useDocumentStore.getState().execute(createAddRequestClassCommand());
    requestDeleteRequestClass("request-class-1", english);
    render(<ConfirmDialogContainer />);

    expect(screen.getByRole("alertdialog", { name: "Delete request class?" })).toBeDefined();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );

    expect(useDocumentStore.getState().draft.requestClasses).toHaveLength(0);
  });

  it("only asks to delete the project when it has content, and then starts a new one", () => {
    requestNewProject(english);
    expect(useUiStore.getState().pendingConfirmation).toBeNull();

    addNode("cache");
    requestNewProject(english);
    expect(useUiStore.getState().pendingConfirmation?.title).toBe("Delete this project?");

    render(<ConfirmDialogContainer />);
    fireEvent.click(screen.getByRole("button", { name: "Delete project" }));

    expect(useDocumentStore.getState().draft.architecture.nodes).toHaveLength(0);
  });
});
