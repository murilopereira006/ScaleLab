import { ValidationError } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft } from "../project-draft";
import {
  defineArchitectureTemplate,
  instantiateTemplate,
  TemplateRegistry,
  type ArchitectureTemplateInput,
} from "./index";

const input = (id: string, version: number): ArchitectureTemplateInput => ({
  id,
  version,
  title: { en: "Simple monolith", "pt-BR": "Monólito simples" },
  summary: { en: "One server.", "pt-BR": "Um servidor." },
  learningGoals: [{ en: "A single point of failure", "pt-BR": "Um ponto único de falha" }],
  draft: { ...createEmptyProjectDraft("Template"), seed: 7 },
});

describe("architecture templates", () => {
  it("are checked when they are defined", () => {
    expect(defineArchitectureTemplate(input("simple-monolith", 1)).id).toBe("simple-monolith");
    expect(() => defineArchitectureTemplate(input("Not An Id", 1))).toThrow();
    expect(() => defineArchitectureTemplate(input("ok", 0))).toThrow();
    expect(() =>
      defineArchitectureTemplate({
        ...input("ok", 1),
        title: { en: "Only English", "pt-BR": "" },
      }),
    ).toThrow();
  });

  it("start a project named in the language asked for, with nothing of the learner's yet", () => {
    const template = defineArchitectureTemplate({
      ...input("simple-monolith", 1),
      draft: {
        ...createEmptyProjectDraft("x"),
        seed: 7,
        slos: [{ kind: "objective", id: "p95", name: "p95", metric: "latency-p95-ms", target: 1 }],
      },
    });
    const english = instantiateTemplate(template, "en");
    const portuguese = instantiateTemplate(template, "pt-BR");
    expect(english.name).toBe("Simple monolith");
    expect(english.architecture.name).toBe("Simple monolith");
    expect(portuguese.name).toBe("Monólito simples");
    expect(english.slos).toEqual([]);
    expect(english.scenarios).toEqual([]);
    expect(english.costSettings).toBeNull();
    expect(english.seed).toBe(7);
  });
});

describe("template registry", () => {
  it("keeps every version and lists the latest of each, in the order they came", () => {
    const registry = new TemplateRegistry();
    registry.register(defineArchitectureTemplate(input("a", 1)));
    registry.register(defineArchitectureTemplate(input("b", 1)));
    registry.register(defineArchitectureTemplate(input("a", 2)));

    expect(registry.get("a")?.version).toBe(2);
    expect(registry.get("a", 1)?.version).toBe(1);
    expect(registry.get("a", 3)).toBeUndefined();
    expect(registry.get("none")).toBeUndefined();
    expect(registry.list().map((template) => [template.id, template.version])).toEqual([
      ["a", 2],
      ["b", 1],
    ]);
    expect(registry.versionsOf("a").map((template) => template.version)).toEqual([1, 2]);
  });

  it("refuses a version that is not newer than the latest", () => {
    const registry = new TemplateRegistry();
    registry.register(defineArchitectureTemplate(input("a", 2)));
    expect(() => {
      registry.register(defineArchitectureTemplate(input("a", 2)));
    }).toThrow(ValidationError);
    expect(() => {
      registry.register(defineArchitectureTemplate(input("a", 1)));
    }).toThrow(ValidationError);
    expect(registry.list()).toHaveLength(1);
  });
});
