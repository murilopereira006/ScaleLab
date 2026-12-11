import { EMPTY_HISTORY, createEmptyProjectDraft } from "@scalelab/application";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { ConfirmDialogContainer } from "../confirmations/ConfirmDialogContainer";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { ValidationPanelContainer } from "../validation/ValidationPanelContainer";
import { ProjectFileControlsContainer } from "./ProjectFileControlsContainer";

beforeEach(() => {
  useDocumentStore.setState({ draft: createEmptyProjectDraft(), history: EMPTY_HISTORY });
  useUiStore.setState({ projectMessage: null, pendingConfirmation: null, selectedNodeIds: [] });
});

describe("project file controls in Portuguese", () => {
  it("labels the buttons in Portuguese", () => {
    renderWithLocale(<ProjectFileControlsContainer />, "pt-BR");

    expect(screen.getByRole("group", { name: "Arquivo de projeto" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Novo projeto" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Exportar" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Importar" })).toBeDefined();
  });

  it("explains in Portuguese why an incomplete project cannot be exported", () => {
    renderWithLocale(<ProjectFileControlsContainer />, "pt-BR");

    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));

    const message = useUiStore.getState().projectMessage;
    expect(message?.title).toContain("não está completo o bastante");
    expect(message?.details).toContain(
      "Adicione ao menos uma classe de requisição descrevendo o caminho de uma requisição.",
    );
  });

  it("reports a file that is not JSON in Portuguese", async () => {
    renderWithLocale(<ProjectFileControlsContainer />, "pt-BR");

    fireEvent.change(screen.getByLabelText("Arquivo de projeto a importar"), {
      target: { files: [new File(["{nope"], "x.json", { type: "application/json" })] },
    });

    await waitFor(() => {
      expect(useUiStore.getState().projectMessage?.details).toEqual([
        "O arquivo não é um JSON válido.",
      ]);
    });
  });
});

describe("confirmation and validation in Portuguese", () => {
  it("asks to delete the project in Portuguese", () => {
    useDocumentStore.setState({
      draft: {
        ...createEmptyProjectDraft(),
        workload: {
          profile: { kind: "constant", requestsPerSecond: 1 },
          durationMs: 1,
          classMix: [],
          arrivalModel: "poisson",
        },
      },
    });
    renderWithLocale(
      <>
        <ProjectFileControlsContainer />
        <ConfirmDialogContainer />
      </>,
      "pt-BR",
    );

    fireEvent.click(screen.getByRole("button", { name: "Novo projeto" }));

    expect(screen.getByRole("alertdialog", { name: "Excluir este projeto?" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Excluir projeto" })).toBeDefined();
  });

  it("lists what a new project needs in Portuguese", () => {
    renderWithLocale(<ValidationPanelContainer />, "pt-BR");

    expect(screen.getByText(/2 itens a corrigir/)).toBeDefined();
    expect(screen.getByText(/Crie uma carga de trabalho/)).toBeDefined();
  });
});
