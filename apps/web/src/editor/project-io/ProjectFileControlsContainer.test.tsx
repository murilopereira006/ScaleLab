import {
  EMPTY_HISTORY,
  createAddEdgeCommand,
  createAddNodeCommand,
  createAddRequestClassCommand,
  createAddRequestStepCommand,
  createCreateWorkloadCommand,
  createEmptyProjectDraft,
} from "@scalelab/application";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { componentRegistry } from "../component-registry";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { ProjectFileControlsContainer } from "./ProjectFileControlsContainer";

const downloads: { name: string; text: string }[] = [];

function addNode(type: string) {
  const definition = componentRegistry.list().find((candidate) => candidate.type === type);
  if (definition === undefined) {
    throw new Error(`${type} missing`);
  }
  useDocumentStore
    .getState()
    .execute(createAddNodeCommand({ definition, position: { x: 0, y: 0 } }));
}

function buildCompleteProject() {
  const { execute } = useDocumentStore.getState();
  addNode("traffic-generator");
  addNode("application-server");
  execute(
    createAddEdgeCommand({
      sourceNodeId: "traffic-generator-1",
      sourcePortId: "requests",
      targetNodeId: "application-server-1",
      targetPortId: "requests",
      portKind: "request",
    }),
  );
  execute(createAddRequestClassCommand());
  execute(createAddRequestStepCommand("request-class-1", "application-server-1"));
  execute(createCreateWorkloadCommand());
}

beforeEach(() => {
  useDocumentStore.setState({
    draft: createEmptyProjectDraft("My Project"),
    history: EMPTY_HISTORY,
  });
  useUiStore.setState({ projectMessage: null, selectedNodeIds: [], selectedEdgeId: null });
  downloads.length = 0;
  vi.stubGlobal("URL", {
    createObjectURL: () => "blob:test",
    revokeObjectURL: () => undefined,
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, text: "" });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function chooseFile(content: string, name = "project.json") {
  const input = screen.getByLabelText("Project file to import");
  fireEvent.change(input, {
    target: { files: [new File([content], name, { type: "application/json" })] },
  });
}

describe("ProjectFileControlsContainer", () => {
  it("explains what is missing instead of exporting an incomplete project", () => {
    render(<ProjectFileControlsContainer />);

    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    const message = useUiStore.getState().projectMessage;
    expect(message?.tone).toBe("error");
    expect(message?.details.join(" ")).toContain("request class");
    expect(downloads).toHaveLength(0);
  });

  it("downloads a complete project under a safe file name", () => {
    buildCompleteProject();
    render(<ProjectFileControlsContainer />);

    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    expect(downloads.map((download) => download.name)).toEqual(["my-project.scalelab.json"]);
    expect(useUiStore.getState().projectMessage?.title).toBe("Project exported.");
  });

  it("rejects a file that is not a project and keeps the current one", async () => {
    render(<ProjectFileControlsContainer />);

    chooseFile("this is not json");

    await waitFor(() => {
      expect(useUiStore.getState().projectMessage?.tone).toBe("error");
    });
    expect(useDocumentStore.getState().draft.name).toBe("My Project");
  });

  it("imports a project exported by the app", async () => {
    buildCompleteProject();
    let exported = "";
    vi.spyOn(Blob.prototype, "text").mockImplementation(() => Promise.resolve(exported));
    render(<ProjectFileControlsContainer />);
    const { exportProjectFile } = await import("@scalelab/application");
    exported = exportProjectFile(useDocumentStore.getState().draft, componentRegistry, new Date());
    useDocumentStore.setState({ draft: createEmptyProjectDraft("Something else") });

    chooseFile(exported);

    await waitFor(() => {
      expect(useDocumentStore.getState().draft.name).toBe("My Project");
    });
    expect(useDocumentStore.getState().draft.architecture.nodes).toHaveLength(2);
  });
});
