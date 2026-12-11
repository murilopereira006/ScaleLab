import {
  createAddEdgeCommand,
  createAddNodeCommand,
  createEmptyProjectDraft,
} from "@scalelab/application";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { componentRegistry } from "../component-registry";
import { useDocumentStore } from "../state/document-store";
import { RequestClassEditorContainer } from "./RequestClassEditorContainer";

function addNode(type: string) {
  const definition = componentRegistry.list().find((candidate) => candidate.type === type);
  if (definition === undefined) {
    throw new Error(`${type} missing`);
  }
  useDocumentStore
    .getState()
    .execute(createAddNodeCommand({ definition, position: { x: 0, y: 0 } }));
}

function buildArchitecture() {
  addNode("traffic-generator");
  addNode("application-server");
  addNode("sql-database");
  const { execute } = useDocumentStore.getState();
  execute(
    createAddEdgeCommand({
      sourceNodeId: "traffic-generator-1",
      sourcePortId: "requests",
      targetNodeId: "application-server-1",
      targetPortId: "requests",
      portKind: "request",
    }),
  );
  execute(
    createAddEdgeCommand({
      sourceNodeId: "application-server-1",
      sourcePortId: "queries",
      targetNodeId: "sql-database-1",
      targetPortId: "queries",
      portKind: "sql",
    }),
  );
}

function addStepOn(nodeName: string) {
  fireEvent.change(screen.getByRole("combobox", { name: "Add a step on" }), {
    target: { value: nodeName },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add step" }));
}

beforeEach(() => {
  useDocumentStore.setState({ draft: createEmptyProjectDraft() });
});

describe("RequestClassEditorContainer", () => {
  it("invites the user to create the first class", () => {
    render(<RequestClassEditorContainer />);

    expect(screen.getByText(/Add one to start/)).toBeDefined();
  });

  it("creates a class that starts without steps and says so", () => {
    render(<RequestClassEditorContainer />);

    fireEvent.click(screen.getByRole("button", { name: "Add request class" }));

    expect(useDocumentStore.getState().draft.requestClasses).toHaveLength(1);
    expect(screen.getByText(/Add at least one step/)).toBeDefined();
  });

  it("builds a path step by step with units on every demand", () => {
    buildArchitecture();
    render(<RequestClassEditorContainer />);
    fireEvent.click(screen.getByRole("button", { name: "Add request class" }));

    addStepOn("application-server-1");
    addStepOn("sql-database-1");

    expect(screen.getByRole("textbox", { name: "CPU time, step 1 (ms)" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Disk IOPS, step 2 (IOPS)" })).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Query type, step 2" })).toBeDefined();
    expect(screen.queryByRole("combobox", { name: "Query type, step 1" })).toBeNull();
    expect(screen.queryByText(/no earlier step is connected/)).toBeNull();
  });

  it("validates the path while editing", () => {
    buildArchitecture();
    render(<RequestClassEditorContainer />);
    fireEvent.click(screen.getByRole("button", { name: "Add request class" }));

    addStepOn("sql-database-1");

    expect(screen.getByText(/which no traffic generator reaches/)).toBeDefined();
  });

  it("applies valid demand edits and ignores invalid ones", () => {
    buildArchitecture();
    render(<RequestClassEditorContainer />);
    fireEvent.click(screen.getByRole("button", { name: "Add request class" }));
    addStepOn("application-server-1");
    const input = screen.getByRole("textbox", { name: "CPU time, step 1 (ms)" });

    fireEvent.change(input, { target: { value: "12" } });
    fireEvent.change(input, { target: { value: "-3" } });

    expect(useDocumentStore.getState().draft.requestClasses[0]?.steps[0]?.cpuTimeMs).toBe(12);
  });

  it("reorders and removes steps", () => {
    buildArchitecture();
    render(<RequestClassEditorContainer />);
    fireEvent.click(screen.getByRole("button", { name: "Add request class" }));
    addStepOn("application-server-1");
    addStepOn("sql-database-1");

    fireEvent.click(screen.getByRole("button", { name: "Move step 2 up" }));
    expect(useDocumentStore.getState().draft.requestClasses[0]?.steps.map((s) => s.nodeId)).toEqual(
      ["sql-database-1", "application-server-1"],
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove step 1" }));
    expect(useDocumentStore.getState().draft.requestClasses[0]?.steps).toHaveLength(1);
  });
});
