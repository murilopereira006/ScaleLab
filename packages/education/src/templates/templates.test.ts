import { instantiateTemplate } from "@scalelab/application";
import { describe, expect, it } from "vitest";
import { FREE_TEMPLATES, createTemplateRegistry } from "./index";

describe("the free templates", () => {
  it("have ids that do not repeat and are lowercase words", () => {
    const ids = FREE_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });

  it("start a learner's project with none of their own scenarios or settings", () => {
    for (const template of FREE_TEMPLATES) {
      const draft = instantiateTemplate(template, "pt-BR");
      expect(draft.scenarios).toEqual([]);
      expect(draft.slos).toEqual([]);
      expect(draft.costSettings).toBeNull();
      expect(draft.architecture.nodes.length).toBeGreaterThan(1);
    }
  });

  it("are all in the registry that comes with the package", () => {
    expect(createTemplateRegistry().list()).toHaveLength(FREE_TEMPLATES.length);
  });

  it("put every node they name in a request class on the canvas", () => {
    for (const template of FREE_TEMPLATES) {
      const nodeIds = new Set(template.draft.architecture.nodes.map((node) => node.id as string));
      for (const requestClass of template.draft.requestClasses) {
        for (const step of requestClass.steps) {
          expect(nodeIds.has(step.nodeId)).toBe(true);
        }
      }
      for (const node of template.draft.architecture.nodes) {
        expect(template.draft.layout.nodePositions[node.id]).toBeDefined();
      }
    }
  });
});
