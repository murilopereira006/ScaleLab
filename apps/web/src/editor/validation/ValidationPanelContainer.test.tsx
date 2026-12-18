import {
  EMPTY_HISTORY,
  createAddNodeCommand,
  createEmptyProjectDraft,
  createAddRequestClassCommand,
} from "@scalelab/application";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { componentRegistry } from "../component-registry";
import { useDocumentStore } from "../state/document-store";
import { selectActivePanelTab, useUiStore } from "../state/ui-store";
import { ValidationPanelContainer } from "./ValidationPanelContainer";

beforeEach(() => {
  useDocumentStore.setState({ draft: createEmptyProjectDraft(), history: EMPTY_HISTORY });
  useUiStore.setState({
    selectedNodeIds: [],
    selectedEdgeId: null,
    mode: "build",
    panelTabByMode: { build: "validation", simulate: "run", challenge: "challenges" },
    selectedRequestClassId: null,
  });
});

function addNodeWithInvalidConfig() {
  const definition = componentRegistry.list().find((candidate) => candidate.type === "cache");
  if (definition === undefined) {
    throw new Error("cache missing");
  }
  const { execute } = useDocumentStore.getState();
  execute(createAddNodeCommand({ definition, position: { x: 0, y: 0 } }));
  execute({
    label: "Break the config",
    apply: (draft) => ({
      ...draft,
      architecture: {
        ...draft.architecture,
        nodes: draft.architecture.nodes.map((node) => ({
          ...node,
          config: { ...node.config, memoryBytes: -1 },
        })),
      },
    }),
  });
}

describe("ValidationPanelContainer", () => {
  it("lists what a new project still needs", () => {
    render(<ValidationPanelContainer />);

    expect(screen.getByText(/Add at least one request class/)).toBeDefined();
    expect(screen.getByText(/Create a workload/)).toBeDefined();
  });

  it("takes the user to the component an issue is about", () => {
    addNodeWithInvalidConfig();
    render(<ValidationPanelContainer />);

    fireEvent.click(screen.getByRole("button", { name: /Cache 1:/ }));

    expect(useUiStore.getState().selectedNodeIds).toEqual(["cache-1"]);
  });

  it("opens the request class editor on the class an issue is about", () => {
    useDocumentStore.getState().execute(createAddRequestClassCommand());
    render(<ValidationPanelContainer />);

    fireEvent.click(screen.getByRole("button", { name: /Request class 1:/ }));

    expect(useUiStore.getState().selectedRequestClassId).toBe("request-class-1");
    expect(selectActivePanelTab(useUiStore.getState())).toBe("traffic");
  });

  it("does not offer navigation for problems about the project as a whole", () => {
    render(<ValidationPanelContainer />);

    const wholeProjectItem = screen.getByText(/Add at least one request class/).closest("li");

    expect(wholeProjectItem?.querySelector("button")).toBeNull();
  });
});
