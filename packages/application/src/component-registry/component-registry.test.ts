import { componentTypeIdSchema, portIdSchema, ValidationError } from "@scalelab/domain";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { ComponentRegistry } from "./component-registry";
import { defineNodeDefinition } from "./define-node-definition";

const configSchema = z.object({ replicas: z.number().int().positive() });

function createDefinition(typeName = "sample-service") {
  return defineNodeDefinition({
    type: componentTypeIdSchema.parse(typeName),
    displayName: "Sample service",
    description: "A component used to test the registry.",
    category: "compute",
    ports: [
      { id: portIdSchema.parse("requests"), name: "Requests", direction: "input", kind: "request" },
    ],
    configSchema,
    defaultConfig: { replicas: 1 },
    isSimulatable: false,
  });
}

describe("defineNodeDefinition", () => {
  it("accepts a consistent definition", () => {
    expect(createDefinition().defaultConfig).toEqual({ replicas: 1 });
  });

  it("rejects a default config that violates the schema", () => {
    expect(() =>
      defineNodeDefinition({ ...createDefinition(), defaultConfig: { replicas: 0 } }),
    ).toThrow(ValidationError);
  });

  it("accepts a simulatable definition that names its models", () => {
    const definition = defineNodeDefinition({
      ...createDefinition(),
      isSimulatable: true,
      simulationModel: {
        analytical: ["queueing"],
        discreteEvent: ["requestLifecycle"],
        documentation: "x.md",
      },
    });

    expect(definition.simulationModel?.analytical).toEqual(["queueing"]);
  });

  it("rejects a simulatable definition without models, and models without the flag", () => {
    expect(() => defineNodeDefinition({ ...createDefinition(), isSimulatable: true })).toThrow(
      ValidationError,
    );
    expect(() =>
      defineNodeDefinition({
        ...createDefinition(),
        simulationModel: { analytical: [], discreteEvent: [], documentation: "x.md" },
      }),
    ).toThrow(ValidationError);
  });

  it("rejects repeated port identifiers", () => {
    const [port] = createDefinition().ports;
    if (port === undefined) {
      throw new Error("The sample definition must declare a port");
    }

    expect(() => defineNodeDefinition({ ...createDefinition(), ports: [port, port] })).toThrow(
      /more than once/,
    );
  });
});

describe("ComponentRegistry", () => {
  it("returns a registered definition by type", () => {
    const registry = new ComponentRegistry();
    const definition = createDefinition();

    registry.register(definition);

    expect(registry.get(definition.type)).toBe(definition);
    expect(registry.has(definition.type)).toBe(true);
  });

  it("lists definitions in registration order", () => {
    const registry = new ComponentRegistry();
    registry.register(createDefinition("first"));
    registry.register(createDefinition("second"));

    expect(registry.list().map((definition) => definition.type)).toEqual(["first", "second"]);
  });

  it("rejects registering the same type twice", () => {
    const registry = new ComponentRegistry();
    registry.register(createDefinition());

    expect(() => {
      registry.register(createDefinition());
    }).toThrow(ValidationError);
  });

  it("reports unknown types", () => {
    const registry = new ComponentRegistry();
    const unknownType = componentTypeIdSchema.parse("ghost");

    expect(registry.get(unknownType)).toBeUndefined();
    expect(() => registry.require(unknownType)).toThrow(/Unknown component type/);
  });
});
