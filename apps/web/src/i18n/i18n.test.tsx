import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { I18nProvider } from "./I18nProvider";
import { LOCALE_STORAGE_KEY, detectLocale, readStoredLocale, writeStoredLocale } from "./locale";
import { en } from "./messages.en";
import { ptBR } from "./messages.pt-BR";
import { createLooseTranslator, createTranslator } from "./translate";
import { useI18n } from "./useI18n";
import type { Message } from "./i18n.types";

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = "";
});

describe("detectLocale", () => {
  it.each([
    [["pt-BR", "en"], "pt-BR"],
    [["pt-PT"], "pt-BR"],
    [["pt"], "pt-BR"],
    [["en-US"], "en"],
    [["fr-FR", "pt-BR"], "pt-BR"],
    [["fr-FR", "de"], "en"],
    [[], "en"],
  ] as const)("%j resolves to %s", (languages, expected) => {
    expect(detectLocale(languages)).toBe(expected);
  });
});

describe("stored locale", () => {
  it("round-trips a choice", () => {
    writeStoredLocale("pt-BR");

    expect(readStoredLocale()).toBe("pt-BR");
  });

  it("ignores values that are not a supported locale", () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, "klingon");

    expect(readStoredLocale()).toBeNull();
  });
});

describe("catalog parity", () => {
  const placeholdersOf = (message: Message): string[] => {
    const texts = typeof message === "string" ? [message] : [message.one, message.other];
    return texts
      .flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? ""))
      .sort();
  };
  const english: Readonly<Record<string, Message>> = en;
  const portuguese: Readonly<Record<string, Message>> = ptBR;

  it("defines exactly the same keys in both languages", () => {
    expect(Object.keys(portuguese).sort()).toEqual(Object.keys(english).sort());
  });

  it("keeps the same kind of message and the same placeholders for every key", () => {
    for (const [key, message] of Object.entries(english)) {
      const translated = portuguese[key];
      expect(translated, key).toBeDefined();
      if (translated === undefined) {
        continue;
      }
      expect(typeof translated === "string", `${key} must stay ${typeof message}`).toBe(
        typeof message === "string",
      );
      expect(new Set(placeholdersOf(translated)), key).toEqual(new Set(placeholdersOf(message)));
    }
  });

  it("never leaves a message empty", () => {
    for (const message of [...Object.values(english), ...Object.values(portuguese)]) {
      const texts = typeof message === "string" ? [message] : [message.one, message.other];
      texts.forEach((text) => {
        expect(text.trim()).not.toBe("");
      });
    }
  });
});

describe("createTranslator", () => {
  it("falls back to the key text of the loose translator for unknown keys", () => {
    expect(createLooseTranslator("pt-BR")("component.unknown.name", "Unknown thing")).toBe(
      "Unknown thing",
    );
  });

  it("translates a known key in both languages", () => {
    expect(createTranslator("en")("app.name")).toBe("ScaleLab");
    expect(createTranslator("pt-BR")("app.name")).toBe("ScaleLab");
  });
});

describe("I18nProvider", () => {
  function Probe() {
    const { locale, setLocale, formatNumber } = useI18n();
    return (
      <>
        <p>{locale}</p>
        <p data-testid="number">{formatNumber(1234.5)}</p>
        <button
          type="button"
          onClick={() => {
            setLocale("pt-BR");
          }}
        >
          switch
        </button>
      </>
    );
  }

  it("defaults to English without a provider", () => {
    const { result } = renderHook(() => useI18n());

    expect(result.current.locale).toBe("en");
  });

  it("uses the requested initial language and sets the document language", () => {
    render(
      <I18nProvider initialLocale="pt-BR">
        <Probe />
      </I18nProvider>,
    );

    expect(screen.getByText("pt-BR")).toBeDefined();
    expect(document.documentElement.lang).toBe("pt-BR");
  });

  it("switches language, remembers it and formats numbers for it", () => {
    render(
      <I18nProvider initialLocale="en">
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("number").textContent).toBe("1,234.5");

    fireEvent.click(screen.getByRole("button", { name: "switch" }));

    expect(screen.getByTestId("number").textContent).toBe("1.234,5");
    expect(document.documentElement.lang).toBe("pt-BR");
    expect(readStoredLocale()).toBe("pt-BR");
  });

  it("makes validation messages follow the language", () => {
    render(
      <I18nProvider initialLocale="pt-BR">
        <Probe />
      </I18nProvider>,
    );

    const result = z.number().safeParse("x");

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/Entrada inválida|esperado/i);
    act(() => {
      window.localStorage.clear();
    });
  });
});
