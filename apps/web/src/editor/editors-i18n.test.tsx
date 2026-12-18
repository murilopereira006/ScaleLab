import {
  EMPTY_HISTORY,
  createAddNodeCommand,
  createAddRequestClassCommand,
  createCreateWorkloadCommand,
  createEmptyProjectDraft,
} from "@scalelab/application";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { renderWithLocale } from "../test-utils/render-with-locale";
import { componentRegistry } from "./component-registry";
import { NumberField } from "./forms/NumberField";
import { BottomPanelContainer } from "./panel/BottomPanelContainer";
import { SaveStatus } from "./persistence/SaveStatus";
import { RequestClassEditorContainer } from "./request-classes/RequestClassEditorContainer";
import { useDocumentStore } from "./state/document-store";
import { useUiStore } from "./state/ui-store";
import { EditorToolbarContainer } from "./toolbar/EditorToolbarContainer";
import { translateHistoryLabel } from "./toolbar/history-label";
import { createI18nContextValue } from "../i18n";
import { WorkloadEditorContainer } from "./workload/WorkloadEditorContainer";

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
    selectedRequestClassId: null,
    mode: "build",
    panelTabByMode: { build: "traffic", simulate: "run", challenge: "challenges" },
  });
});

describe("request class editor in Portuguese", () => {
  it("translates the editor and the problems it reports", () => {
    addNode("sql-database");
    const { execute } = useDocumentStore.getState();
    execute(createAddRequestClassCommand());
    renderWithLocale(<RequestClassEditorContainer />, "pt-BR");
    expect(screen.getByText(/Adicione ao menos um passo/)).toBeDefined();

    fireEvent.change(screen.getByRole("combobox", { name: "Adicionar um passo em" }), {
      target: { value: "sql-database-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar passo" }));

    expect(screen.getByRole("textbox", { name: "Tempo de CPU, passo 1 (ms)" })).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Tipo de consulta, passo 1" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Mover o passo 1 para cima" })).toBeDefined();
    expect(screen.getByText(/que nenhum gerador de tráfego alcança/)).toBeDefined();
  });
});

describe("new request classes in Portuguese", () => {
  it("names a new class in the language of the interface", () => {
    renderWithLocale(<RequestClassEditorContainer />, "pt-BR");

    fireEvent.click(screen.getByRole("button", { name: "Adicionar classe de requisição" }));

    expect(useDocumentStore.getState().draft.requestClasses[0]?.name).toBe(
      "Classe de requisição 1",
    );
  });
});

describe("workload editor in Portuguese", () => {
  it("translates shapes, parameters, units and the cross-field problems", () => {
    useDocumentStore.getState().execute(createAddRequestClassCommand());
    useDocumentStore.getState().execute(createCreateWorkloadCommand());
    renderWithLocale(<WorkloadEditorContainer />, "pt-BR");

    expect(screen.getByRole("textbox", { name: "Taxa (requisições/s)" })).toBeDefined();
    fireEvent.change(screen.getByRole("combobox", { name: "Formato da carga" }), {
      target: { value: "spike" },
    });
    expect(screen.getByRole("textbox", { name: "Taxa de pico (requisições/s)" })).toBeDefined();
    fireEvent.change(screen.getByRole("textbox", { name: "Duração (ms)" }), {
      target: { value: "1000" },
    });

    expect(
      screen.getByText("O pico deve terminar antes do fim da carga de trabalho."),
    ).toBeDefined();
    expect(screen.getByText("Mistura de requisições (pesos relativos)")).toBeDefined();
  });
});

describe("panel, toolbar and status in Portuguese", () => {
  it("translates the tabs and shows the number of problems", () => {
    renderWithLocale(<BottomPanelContainer />, "pt-BR");

    expect(screen.getByRole("tablist", { name: "Seções de análise" })).toBeDefined();
    expect(screen.getByRole("tab", { name: "Tráfego" })).toBeDefined();
    expect(screen.getByRole("tab", { name: "Estimativa" })).toBeDefined();
    expect(screen.getByRole("tab", { name: "Validação (2)" })).toBeDefined();
  });

  it("translates the history tooltips, including the name of the component added", () => {
    addNode("cache");
    renderWithLocale(<EditorToolbarContainer />, "pt-BR");

    expect(screen.getByRole("button", { name: "Desfazer" }).getAttribute("title")).toBe(
      "Desfazer: Adicionar Cache (Ctrl+Z)",
    );
    expect(screen.getByRole("button", { name: "Organizar" })).toBeDefined();
  });

  it("translates fixed history labels and leaves unknown ones alone", () => {
    const portuguese = createI18nContextValue("pt-BR");

    expect(translateHistoryLabel("Move nodes", portuguese)).toBe("Mover nós");
    expect(translateHistoryLabel("Add Application server", portuguese)).toBe(
      "Adicionar Servidor de aplicação",
    );
    expect(translateHistoryLabel("Something unforeseen", portuguese)).toBe("Something unforeseen");
  });

  it("says in Portuguese what is happening with the saved project", () => {
    const { unmount } = renderWithLocale(<SaveStatus status={{ kind: "saving" }} />, "pt-BR");
    expect(screen.getByRole("status").textContent).toBe("Salvando…");
    unmount();

    renderWithLocale(<SaveStatus status={{ kind: "save-failed" }} />, "pt-BR");
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível salvar");
  });

  it("explains number input mistakes in Portuguese", () => {
    renderWithLocale(
      <NumberField
        label="Taxa"
        value={1}
        minimum={0}
        isMinimumExclusive
        onCommit={() => undefined}
      />,
      "pt-BR",
    );

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0" } });

    expect(screen.getByText("Deve ser maior que 0.")).toBeDefined();
  });
});
