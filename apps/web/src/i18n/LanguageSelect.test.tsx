import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "../shell/AppShell";
import { ThemeToggle } from "../theme/ThemeToggle";
import { renderWithLocale } from "../test-utils/render-with-locale";
import { I18nProvider } from "./I18nProvider";
import { LanguageSelect } from "./LanguageSelect";
import { readStoredLocale } from "./locale";

beforeEach(() => {
  window.localStorage.clear();
});

describe("LanguageSelect", () => {
  it("lists each language by its own name", () => {
    render(
      <I18nProvider initialLocale="en">
        <LanguageSelect />
      </I18nProvider>,
    );

    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "English",
      "Português (Brasil)",
    ]);
  });

  it("changes the language of the whole interface, remembers it and updates the document", () => {
    render(
      <I18nProvider initialLocale="en">
        <LanguageSelect />
        <ThemeToggle preference="system" onPreferenceChange={() => undefined} />
      </I18nProvider>,
    );
    expect(screen.getByRole("combobox", { name: "Theme" })).toBeDefined();

    fireEvent.change(screen.getByRole("combobox", { name: "Language" }), {
      target: { value: "pt-BR" },
    });

    expect(screen.getByRole("combobox", { name: "Idioma" })).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Tema" })).toBeDefined();
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toContain("Escuro");
    expect(document.documentElement.lang).toBe("pt-BR");
    expect(readStoredLocale()).toBe("pt-BR");
  });
});

describe("application shell in Portuguese", () => {
  it("names its regions in Portuguese", () => {
    renderWithLocale(<AppShell />, "pt-BR");

    expect(screen.getByRole("complementary", { name: "Paleta de componentes" })).toBeDefined();
    expect(screen.getByRole("main", { name: "Canvas da arquitetura" })).toBeDefined();
    expect(screen.getByRole("complementary", { name: "Inspetor" })).toBeDefined();
    expect(screen.getByRole("region", { name: "Painel de análise" })).toBeDefined();
  });
});
