import { EMPTY_HISTORY, createEmptyProjectDraft } from "@scalelab/application";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { useDocumentStore } from "../state/document-store";
import { ComponentPaletteContainer } from "./ComponentPaletteContainer";

describe("component palette in Portuguese", () => {
  it("translates labels, component names and categories", () => {
    renderWithLocale(<ComponentPaletteContainer />, "pt-BR");

    expect(screen.getByRole("searchbox", { name: "Buscar componentes" })).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Categoria" })).toBeDefined();
    expect(screen.getByText("Servidor de aplicação")).toBeDefined();
    expect(screen.queryByText(/Ainda não simulável/)).toBeNull();
    const titles = screen.getAllByRole("listitem").map((item) => item.getAttribute("title"));
    expect(
      titles.filter((title) =>
        title?.includes("Simulado por: motor analítico e motor de eventos discretos"),
      ),
    ).toHaveLength(8);
    expect(
      screen.getByRole("button", { name: "Adicionar Gerador de tráfego ao canvas" }),
    ).toBeDefined();
  });

  it("searches in the language being displayed", () => {
    renderWithLocale(<ComponentPaletteContainer />, "pt-BR");

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar componentes" }), {
      target: { value: "balanceador" },
    });

    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Balanceador de carga")).toBeDefined();
  });

  it("explains in Portuguese when nothing matches", () => {
    renderWithLocale(<ComponentPaletteContainer />, "pt-BR");

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar componentes" }), {
      target: { value: "zzz" },
    });

    expect(screen.getByRole("status").textContent).toBe("Nenhum componente corresponde à busca.");
  });
});

describe("names of new things in Portuguese", () => {
  it("names a new component in the language of the interface", () => {
    useDocumentStore.setState({ draft: createEmptyProjectDraft(), history: EMPTY_HISTORY });
    renderWithLocale(<ComponentPaletteContainer />, "pt-BR");

    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar Servidor de aplicação ao canvas" }),
    );

    const [node] = useDocumentStore.getState().draft.architecture.nodes;
    expect(node?.name).toBe("Servidor de aplicação 1");
    expect(node?.id).toBe("application-server-1");
  });
});
