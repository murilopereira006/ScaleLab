import {
  createAddEdgeCommand,
  createAddNodeCommand,
  createEmptyProjectDraft,
} from "@scalelab/application";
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

    expect(
      screen.getByText(/Select a component or a connection to edit its settings/),
    ).toBeDefined();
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

describe("InspectorContainer for connections", () => {
  function addConnectedPair() {
    const registry = componentRegistry;
    const find = (type: string) => {
      const definition = registry.list().find((candidate) => candidate.type === type);
      if (definition === undefined) {
        throw new Error(`${type} missing`);
      }
      return definition;
    };
    const { execute } = useDocumentStore.getState();
    execute(
      createAddNodeCommand({ definition: find("application-server"), position: { x: 0, y: 0 } }),
    );
    execute(createAddNodeCommand({ definition: find("sql-database"), position: { x: 300, y: 0 } }));
    execute(
      createAddEdgeCommand({
        sourceNodeId: "application-server-1",
        sourcePortId: "queries",
        targetNodeId: "sql-database-1",
        targetPortId: "queries",
        portKind: "sql",
      }),
    );
    useUiStore.getState().selectEdge("edge-1");
  }

  it("shows the connection settings with units and the protocol picked for the traffic kind", () => {
    addConnectedPair();
    render(<InspectorContainer />);

    expect(screen.getByRole("textbox", { name: "Latency (ms)" })).toBeDefined();
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Protocol" }).value).toBe("sql");
  });

  it("applies a valid retry policy to the edge", () => {
    addConnectedPair();
    render(<InspectorContainer />);

    fireEvent.change(screen.getByRole("textbox", { name: "Max retries" }), {
      target: { value: "3" },
    });

    expect(useDocumentStore.getState().draft.architecture.edges[0]?.connection.maxRetries).toBe(3);
  });

  it("rejects retries above the hard cap", () => {
    addConnectedPair();
    render(<InspectorContainer />);

    fireEvent.change(screen.getByRole("textbox", { name: "Max retries" }), {
      target: { value: "50" },
    });

    expect(useDocumentStore.getState().draft.architecture.edges[0]?.connection.maxRetries).toBe(0);
  });

  it("toggles deadline propagation", () => {
    addConnectedPair();
    render(<InspectorContainer />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Propagate deadline" }));

    expect(
      useDocumentStore.getState().draft.architecture.edges[0]?.connection.propagateDeadline,
    ).toBe(true);
  });
});

describe("InspectorContainer with several components", () => {
  function addTwoCaches() {
    const definition = componentRegistry.list().find((candidate) => candidate.type === "cache");
    const sql = componentRegistry.list().find((candidate) => candidate.type === "sql-database");
    if (definition === undefined || sql === undefined) {
      throw new Error("definitions missing");
    }
    const { execute } = useDocumentStore.getState();
    execute(createAddNodeCommand({ definition, position: { x: 0, y: 0 } }));
    execute(createAddNodeCommand({ definition, position: { x: 100, y: 0 } }));
    execute(createAddNodeCommand({ definition: sql, position: { x: 200, y: 0 } }));
  }

  it("applies one edit to every selected component of the same type", () => {
    addTwoCaches();
    useUiStore.getState().selectNodes(["cache-1", "cache-2"]);
    render(<InspectorContainer />);

    fireEvent.change(screen.getByRole("textbox", { name: "TTL (ms)" }), {
      target: { value: "42" },
    });

    const nodes = useDocumentStore.getState().draft.architecture.nodes;
    expect(nodes.slice(0, 2).map((node) => node.config["ttlMs"])).toEqual([42, 42]);
    expect(nodes[2]?.config["ttlMs"]).toBeUndefined();
  });

  it("does not offer a shared form for components of different types", () => {
    addTwoCaches();
    useUiStore.getState().selectNodes(["cache-1", "sql-database-1"]);
    render(<InspectorContainer />);

    expect(screen.getByText(/same type to edit their settings together/)).toBeDefined();
  });

  it("duplicates the selection and selects the copies", () => {
    addTwoCaches();
    useUiStore.getState().selectNodes(["cache-1", "cache-2"]);
    render(<InspectorContainer />);

    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));

    expect(useDocumentStore.getState().draft.architecture.nodes).toHaveLength(5);
    expect(useUiStore.getState().selectedNodeIds).toEqual(["cache-3", "cache-4"]);
  });
});
