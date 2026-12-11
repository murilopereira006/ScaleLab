import { describe, expect, it } from "vitest";
import { createI18nContextValue } from "./I18nProvider";
import { translateConnectionRejection, translateIssue } from "./translate-issue";

const english = createI18nContextValue("en");
const portuguese = createI18nContextValue("pt-BR");

describe("translateIssue", () => {
  it("fills the parameters of the message in each language", () => {
    const issue = {
      code: "UNKNOWN_COMPONENT_TYPE",
      message: "fallback",
      params: { node: "cache-1", type: "teleporter" },
    };

    expect(translateIssue(issue, english)).toBe(
      'Node "cache-1" uses the unknown component type "teleporter".',
    );
    expect(translateIssue(issue, portuguese)).toBe(
      'O nó "cache-1" usa o tipo de componente desconhecido "teleporter".',
    );
  });

  it("picks the wording that matches the variant of the issue", () => {
    const base = { code: "UNKNOWN_EDGE_NODE", message: "fallback" };

    expect(
      translateIssue({ ...base, params: { edge: "e1", node: "x", end: "start" } }, portuguese),
    ).toContain("começa no nó desconhecido");
    expect(
      translateIssue({ ...base, params: { edge: "e1", node: "x", end: "end" } }, portuguese),
    ).toContain("termina no nó desconhecido");
    expect(
      translateIssue(
        { code: "DUPLICATE_ID", message: "m", params: { kind: "request-class", id: "r" } },
        portuguese,
      ),
    ).toContain("classe de requisição");
  });

  it("names port kinds in words in the language of the interface", () => {
    const issue = {
      code: "INCOMPATIBLE_PORT_KINDS",
      message: "fallback",
      params: { edge: "e1", sourceKind: "sql", targetKind: "cache" },
    };

    expect(translateIssue(issue, portuguese)).toBe(
      'A conexão "e1" liga uma porta de "consulta SQL" a uma porta de "consulta ao cache".',
    );
  });

  it("translates the reasons of an invalid workload and of an unsupported file version", () => {
    expect(
      translateIssue(
        {
          code: "INVALID_WORKLOAD",
          message: "m",
          params: { reason: "SPIKE_OUTLIVES_WORKLOAD", detail: "d" },
        },
        portuguese,
      ),
    ).toBe("O pico deve terminar antes do fim da carga de trabalho.");
    expect(
      translateIssue(
        {
          code: "UNSUPPORTED_SCHEMA_VERSION",
          message: "m",
          params: { reason: "newer", fileVersion: 9, supportedVersion: 2 },
        },
        portuguese,
      ),
    ).toContain("versão de schema 9");
  });

  it("shows the detail of a problem that has no wording of its own", () => {
    const issue = {
      code: "INVALID_WORKLOAD",
      message: "m",
      params: { reason: "other", detail: "Texto do Zod" },
    };

    expect(translateIssue(issue, portuguese)).toBe("Texto do Zod");
  });

  it("falls back to the English message for a code without translation", () => {
    expect(
      translateIssue({ code: "SOMETHING_NEW", message: "Something new happened." }, portuguese),
    ).toBe("Something new happened.");
  });
});

describe("translateConnectionRejection", () => {
  it("explains a mismatch with translated port names and kinds", () => {
    const rejection = {
      code: "INCOMPATIBLE_PORT_KINDS",
      message: "fallback",
      params: {
        sourcePortId: "downstream-requests",
        sourcePortName: "Downstream requests",
        sourceNode: "API",
        sourceKind: "request",
        targetPortId: "lookups",
        targetPortName: "Lookups",
        targetNode: "Cache",
        targetKind: "cache",
      },
    };

    expect(translateConnectionRejection(rejection, portuguese)).toBe(
      '"Requisições a dependências" em "API" envia tráfego de requisição, mas "Consultas" em "Cache" recebe tráfego de consulta ao cache. Conecte portas do mesmo tipo.',
    );
    expect(translateConnectionRejection(rejection, english)).toContain(
      "Connect ports of the same kind.",
    );
  });

  it("uses the code of the rejection and its parameters", () => {
    expect(
      translateConnectionRejection(
        { code: "WOULD_CREATE_CYCLE", message: "m", params: { cycle: "a → b → a" } },
        portuguese,
      ),
    ).toContain("a → b → a");
  });
});
