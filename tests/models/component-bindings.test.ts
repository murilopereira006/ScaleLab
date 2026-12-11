import { ANALYTICAL_ENGINE_INFO } from "@scalelab/analytical-engine";
import { MVP_COMPONENT_DEFINITIONS } from "@scalelab/component-catalog";
import { DES_ENGINE_INFO } from "@scalelab/des-engine";
import { describe, expect, it } from "vitest";

/**
 * A component names the models that simulate it, and the engines record the models they use.
 * Neither package can see the other, so this is where a name that points nowhere is caught.
 */
describe("simulation models bound to the MVP components", () => {
  for (const definition of MVP_COMPONENT_DEFINITIONS) {
    describe(definition.type, () => {
      it("points to models that exist in both engines", () => {
        const binding = definition.simulationModel;

        expect(definition.isSimulatable).toBe(true);
        for (const model of binding?.analytical ?? []) {
          expect(Object.keys(ANALYTICAL_ENGINE_INFO.modelVersions)).toContain(model);
        }
        for (const model of binding?.discreteEvent ?? []) {
          expect(Object.keys(DES_ENGINE_INFO.modelVersions)).toContain(model);
        }
      });
    });
  }

  it("covers the eight components of the catalog", () => {
    expect(MVP_COMPONENT_DEFINITIONS.filter((definition) => definition.isSimulatable)).toHaveLength(
      8,
    );
  });
});
