import { createAddNodeCommand, createEmptyProjectDraft } from "@scalelab/application";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { componentRegistry } from "../component-registry";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { InspectorContainer } from "./InspectorContainer";

function addCache() {
  const definition = componentRegistry.list().find((candidate) => candidate.type === "cache");
  if (definition === undefined) {
    throw new Error("cache definition missing");
  }
  useDocumentStore
    .getState()
    .execute(createAddNodeCommand({ definition, position: { x: 0, y: 0 } }));
  useUiStore.getState().selectNodes(["cache-1"]);
}

function configOfCache() {
  return useDocumentStore.getState().draft.architecture.nodes[0]?.config;
}

beforeEach(() => {
  useDocumentStore.setState({ draft: createEmptyProjectDraft() });
  useUiStore.setState({ selectedNodeIds: [], selectedEdgeId: null });
});

describe("InspectorContainer", () => {
  it("asks for a selection when nothing is selected", () => {
    render(<InspectorContainer />);

    expect(screen.getByText("Select a component to edit its settings.")).toBeDefined();
  });

  it("shows a generated form with units for the selected component", () => {
    addCache();
    render(<InspectorContainer />);

    expect(screen.getByRole("textbox", { name: "Memory (bytes)" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "TTL (ms)" })).toBeDefined();
  });

  it("applies a valid edit to the document", () => {
    addCache();
    render(<InspectorContainer />);

    fireEvent.change(screen.getByRole("textbox", { name: "TTL (ms)" }), {
      target: { value: "1000" },
    });

    expect(configOfCache()).toMatchObject({ ttlMs: 1000 });
  });

  it("keeps the document unchanged and flags an invalid edit", () => {
    addCache();
    render(<InspectorContainer />);
    const before = configOfCache();

    fireEvent.change(screen.getByRole("textbox", { name: "Memory (bytes)" }), {
      target: { value: "-5" },
    });

    expect(configOfCache()).toBe(before);
    expect(
      screen.getByRole("textbox", { name: "Memory (bytes)" }).getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("allows clearing a nullable setting to mean no expiry", () => {
    addCache();
    render(<InspectorContainer />);

    fireEvent.change(screen.getByRole("textbox", { name: "TTL (ms)" }), { target: { value: "" } });

    expect(configOfCache()).toMatchObject({ ttlMs: null });
  });

  it("renames the node", () => {
    addCache();
    render(<InspectorContainer />);

    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Session cache" },
    });

    expect(useDocumentStore.getState().draft.architecture.nodes[0]?.name).toBe("Session cache");
  });
});
