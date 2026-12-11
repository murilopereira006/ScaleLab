import {
  EMPTY_HISTORY,
  createAddEdgeCommand,
  createAddNodeCommand,
  createEmptyProjectDraft,
} from "@scalelab/application";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { componentRegistry } from "../component-registry";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { InspectorContainer } from "./InspectorContainer";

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
  useUiStore.setState({ selectedNodeIds: [], selectedEdgeId: null });
});

describe("inspector in Portuguese", () => {
  it("explains how to select in Portuguese", () => {
    renderWithLocale(<InspectorContainer />, "pt-BR");

    expect(screen.getByText(/Selecione um componente ou uma conexão/)).toBeDefined();
  });

  it("shows the generated form with translated names and units", () => {
    addNode("cache");
    useUiStore.getState().selectNodes(["cache-1"]);

    renderWithLocale(<InspectorContainer />, "pt-BR");

    expect(screen.getByRole("textbox", { name: "Memória (bytes)" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "TTL (ms)" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Tamanho do item (bytes)" })).toBeDefined();
    expect(screen.getByText("1 componente selecionado")).toBeDefined();
    expect(screen.getByRole("button", { name: "Duplicar" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Excluir" })).toBeDefined();
  });

  it("translates the options of a choice setting", () => {
    addNode("load-balancer");
    useUiStore.getState().selectNodes(["load-balancer-1"]);

    renderWithLocale(<InspectorContainer />, "pt-BR");

    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(["Rodízio (round robin)", "Menos conexões", "Ponderado"]);
  });

  it("shows the connection settings in Portuguese", () => {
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

    renderWithLocale(<InspectorContainer />, "pt-BR");

    expect(
      screen.getByText(
        /Conexão de application-server-1 para sql-database-1|Conexão de Application server 1 para SQL database 1/,
      ),
    ).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Latência (ms)" })).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Protocolo" })).toBeDefined();
    expect(screen.getByRole("checkbox", { name: "Propagar o prazo" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Excluir conexão" })).toBeDefined();
    expect(screen.queryByRole("textbox", { name: "Pesos das réplicas" })).toBeNull();
  });

  it("shows the health check settings of a load balancer, with units", () => {
    addNode("load-balancer");
    useUiStore.getState().selectNodes(["load-balancer-1"]);

    renderWithLocale(<InspectorContainer />, "pt-BR");

    expect(screen.getByRole("checkbox", { name: "Verificação de saúde" })).toBeDefined();
    expect(
      screen.getByRole("textbox", { name: "Tempo de detecção da verificação de saúde (ms)" }),
    ).toBeDefined();
    expect(
      screen.getByRole("textbox", { name: "Tempo de reintegração da verificação de saúde (ms)" }),
    ).toBeDefined();
  });

  it("lets the weights of the replicas be set on the connection that leaves a balancer", () => {
    addNode("load-balancer");
    addNode("application-server");
    useDocumentStore.getState().execute(
      createAddEdgeCommand({
        sourceNodeId: "load-balancer-1",
        sourcePortId: "balanced-requests",
        targetNodeId: "application-server-1",
        targetPortId: "requests",
        portKind: "request",
      }),
    );
    useUiStore.getState().selectEdge("edge-1");
    renderWithLocale(<InspectorContainer />, "pt-BR");

    fireEvent.change(screen.getByRole("textbox", { name: "Pesos das réplicas" }), {
      target: { value: "3, 1" },
    });

    expect(
      useDocumentStore.getState().draft.architecture.edges[0]?.connection.replicaWeights,
    ).toEqual([3, 1]);
  });

  it("does not accept a weight that is zero or negative", () => {
    addNode("load-balancer");
    addNode("application-server");
    useDocumentStore.getState().execute(
      createAddEdgeCommand({
        sourceNodeId: "load-balancer-1",
        sourcePortId: "balanced-requests",
        targetNodeId: "application-server-1",
        targetPortId: "requests",
        portKind: "request",
      }),
    );
    useUiStore.getState().selectEdge("edge-1");
    renderWithLocale(<InspectorContainer />, "pt-BR");

    fireEvent.change(screen.getByRole("textbox", { name: "Pesos das réplicas" }), {
      target: { value: "2, 0" },
    });

    expect(
      useDocumentStore.getState().draft.architecture.edges[0]?.connection.replicaWeights,
    ).toEqual([]);
  });
});

describe("copies in Portuguese", () => {
  it("names a copy with the Portuguese word", () => {
    addNode("cache");
    useUiStore.getState().selectNodes(["cache-1"]);
    renderWithLocale(<InspectorContainer />, "pt-BR");

    fireEvent.click(screen.getByRole("button", { name: "Duplicar" }));

    expect(useDocumentStore.getState().draft.architecture.nodes[1]?.name).toBe("Cache 1 (cópia)");
  });
});
