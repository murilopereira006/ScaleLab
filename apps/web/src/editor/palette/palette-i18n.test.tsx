import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { ComponentPaletteContainer } from "./ComponentPaletteContainer";

describe("component palette in Portuguese", () => {
  it("translates labels, component names and categories", () => {
    renderWithLocale(<ComponentPaletteContainer />, "pt-BR");

    expect(screen.getByRole("searchbox", { name: "Buscar componentes" })).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Categoria" })).toBeDefined();
    expect(screen.getByText("Servidor de aplicação")).toBeDefined();
    expect(screen.getAllByText(/Ainda não simulável/)).toHaveLength(8);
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
