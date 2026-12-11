import { ValidationError, type SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { buildSimulationModel } from "./simulation-model";
import { chainInput } from "../testing/scenarios";

describe("buildSimulationModel", () => {
  it("works out who calls whom for each class", () => {
    const model = buildSimulationModel(chainInput({ steps: 3 }));
    const [requestClass] = model.classes;

    expect(requestClass?.tree.map((step) => step.parentIndex)).toEqual([null, 0, 1]);
    expect(requestClass?.children).toEqual([[1], [2], []]);
  });

  it("refuses an input that refers to things that do not exist", () => {
    const input = chainInput({ steps: 1 });
    const broken: SimulationInput = {
      ...input,
      requestClasses: input.requestClasses.map((requestClass) => ({
        ...requestClass,
        steps: requestClass.steps.map((step) => ({
          ...step,
          nodeId: "ghost" as typeof step.nodeId,
        })),
      })),
    };

    expect(() => buildSimulationModel(broken)).toThrow(ValidationError);
  });
});
