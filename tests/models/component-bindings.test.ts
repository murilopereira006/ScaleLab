import { ANALYTICAL_ENGINE_INFO } from "@scalelab/analytical-engine";
import { MVP_COMPONENT_DEFINITIONS } from "@scalelab/component-catalog";
import { COST_MODEL_NAMES } from "@scalelab/cost-estimator";
import { DES_ENGINE_INFO } from "@scalelab/des-engine";
import { migrateProjectFile } from "@scalelab/domain";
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

describe("defaults of the load balancer", () => {
  it("are the ones the project file migration writes into older files", () => {
    const balancer = MVP_COMPONENT_DEFINITIONS.find(
      (definition) => definition.type === "load-balancer",
    );
    const migrated = migrateProjectFile({
      schemaVersion: 2,
      project: { name: "Old", savedAt: "2026-12-11T09:00:00.000Z" },
      scenario: {
        architecture: {
          name: "Old",
          nodes: [
            {
              id: "lb",
              componentType: "load-balancer",
              name: "LB",
              config: { strategy: "round-robin" },
            },
          ],
          edges: [],
        },
        requestClasses: [
          {
            id: "read",
            name: "Read",
            clientTimeoutMs: 1000,
            steps: [{ nodeId: "lb", cpuTimeMs: 1 }],
          },
        ],
        workload: {
          profile: { kind: "constant", requestsPerSecond: 1 },
          durationMs: 1000,
          classMix: [{ requestClassId: "read", weight: 1 }],
          arrivalModel: "poisson",
        },
        seed: 1,
      },
      layout: { nodePositions: {} },
    });

    expect(migrated.scenario.architecture.nodes[0]?.config).toEqual(balancer?.defaultConfig);
  });
});

/**
 * A component names the cost models that price it. The catalog cannot see the cost estimator, so
 * this is where a name that points nowhere is caught, and a component with no way to be priced.
 */
describe("cost models bound to the MVP components", () => {
  for (const definition of MVP_COMPONENT_DEFINITIONS) {
    it(`prices ${definition.type} with models the cost estimator has`, () => {
      const binding = definition.costModel;

      expect(binding).toBeDefined();
      expect(binding?.models.length).toBeGreaterThan(0);
      expect(binding?.note.length).toBeGreaterThan(0);
      for (const model of binding?.models ?? []) {
        expect(COST_MODEL_NAMES).toContain(model);
      }
      // `none` stands alone: a component is either priced or free, not both.
      if (binding?.models.includes("none") === true) {
        expect(binding.models).toEqual(["none"]);
      }
    });
  }
});
