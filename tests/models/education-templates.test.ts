import { analyzeArchitecture } from "@scalelab/analytical-engine";
import {
  instantiateTemplate,
  mapGraphToSimulationInput,
  validateProjectDraft,
  type TemplateLocale,
} from "@scalelab/application";
import { createMvpComponentRegistry } from "@scalelab/component-catalog";
import { runDiscreteEventSimulation } from "@scalelab/des-engine";
import { FREE_TEMPLATES, createTemplateRegistry } from "@scalelab/education";
import { describe, expect, it } from "vitest";

/**
 * The templates are what a learner starts from, so each one has to be a complete project that the
 * editor accepts and both engines can run, and that is not broken before anyone touches it.
 */
const components = createMvpComponentRegistry();
const LOCALES: readonly TemplateLocale[] = ["en", "pt-BR"];

describe("free architecture templates", () => {
  it("are the four the plan names, each registered once with the first version", () => {
    const registry = createTemplateRegistry();
    expect(registry.list().map((template) => [template.id, template.version])).toEqual([
      ["simple-monolith", 1],
      ["web-queue-worker", 1],
      ["cache-aside", 1],
      ["home-server", 1],
    ]);
  });

  for (const template of FREE_TEMPLATES) {
    describe(template.id, () => {
      for (const locale of LOCALES) {
        it(`is a complete project with nothing to fix (${locale})`, () => {
          const draft = instantiateTemplate(template, locale);
          expect(validateProjectDraft(draft, components)).toEqual([]);
          expect(draft.name).toBe(template.title[locale]);
        });
      }

      it("explains what it teaches in both languages", () => {
        expect(template.learningGoals.length).toBeGreaterThan(0);
        for (const goal of template.learningGoals) {
          expect(goal.en).not.toBe(goal["pt-BR"]);
        }
      });

      it("is stable as it comes: nothing saturated, and nearly every request answered", () => {
        const input = mapGraphToSimulationInput(instantiateTemplate(template, "en"));
        const analysis = analyzeArchitecture(input);
        expect(analysis.nodes.map((node) => node.status)).not.toContain("saturated");

        const result = runDiscreteEventSimulation(input);
        const [first] = result.classes;
        expect(first?.arrived).toBeGreaterThan(0);
        expect((first?.completed ?? 0) / (first?.arrived ?? 1)).toBeGreaterThan(0.95);
      });

      it("has its components in at least one system, so the C4 view has something to show", () => {
        const draft = instantiateTemplate(template, "en");
        expect(draft.architecture.systems.length).toBeGreaterThan(0);
        const tagged = draft.architecture.nodes.filter((node) => node.systemIds.length > 0);
        expect(tagged.length).toBeGreaterThan(0);
      });
    });
  }

  it("keep the components that share a host nested, as the home server does", () => {
    const home = instantiateTemplate(
      createTemplateRegistry().get("home-server") ?? FREE_TEMPLATES[0],
      "en",
    );
    expect(home.architecture.nodes.filter((node) => node.hostId === "home")).toHaveLength(2);
  });
});
