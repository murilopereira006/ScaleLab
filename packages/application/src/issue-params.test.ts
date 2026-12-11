import {
  architectureSchema,
  componentTypeIdSchema,
  portIdSchema,
  type ValidationError,
} from "@scalelab/domain";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { ComponentRegistry, defineNodeDefinition } from "./component-registry";
import { checkConnection } from "./editor-commands";
import { validateArchitectureGraph } from "./graph-validation";
import { importProjectFile } from "./project-file-io";

function createRegistry(): ComponentRegistry {
  const registry = new ComponentRegistry();
  const define = (type: string, direction: "input" | "output", kind: "request" | "sql") =>
    defineNodeDefinition({
      type: componentTypeIdSchema.parse(type),
      displayName: type,
      description: type,
      category: "compute",
      ports: [{ id: portIdSchema.parse("p"), name: `Port of ${type}`, direction, kind }],
      configSchema: z.object({}),
      defaultConfig: {},
      isSimulatable: false,
    });
  registry.register(define("caller", "output", "request"));
  registry.register(define("callee", "input", "sql"));
  return registry;
}

const architecture = architectureSchema.parse({
  name: "T",
  nodes: [
    { id: "a", componentType: "caller", name: "Caller A", config: {} },
    { id: "b", componentType: "callee", name: "Callee B", config: {} },
    { id: "c", componentType: "teleporter", name: "C", config: {} },
  ],
  edges: [{ id: "e1", sourceNodeId: "a", sourcePortId: "p", targetNodeId: "b", targetPortId: "p" }],
});

describe("validation issues carry the values their message refers to", () => {
  it("names the node and type of an unknown component type", () => {
    const issue = validateArchitectureGraph(architecture, createRegistry()).find(
      (candidate) => candidate.code === "UNKNOWN_COMPONENT_TYPE",
    );

    expect(issue?.params).toEqual({ node: "c", type: "teleporter" });
  });

  it("names the edge and both port kinds of a mismatched connection", () => {
    const issue = validateArchitectureGraph(architecture, createRegistry()).find(
      (candidate) => candidate.code === "INCOMPATIBLE_PORT_KINDS",
    );

    expect(issue?.params).toEqual({ edge: "e1", sourceKind: "request", targetKind: "sql" });
  });

  it("explains a rejected connection with names and kinds", () => {
    const result = checkConnection({ ...architecture, edges: [] }, createRegistry(), {
      sourceNodeId: "a",
      sourcePortId: "p",
      targetNodeId: "b",
      targetPortId: "p",
    });

    expect(result).toMatchObject({
      isValid: false,
      code: "INCOMPATIBLE_PORT_KINDS",
      params: {
        sourceNode: "Caller A",
        targetNode: "Callee B",
        sourceKind: "request",
        targetKind: "sql",
        sourcePortId: "p",
      },
    });
  });

  it("reports why an imported file was refused", () => {
    try {
      importProjectFile("{nope", createRegistry());
      expect.unreachable("the import should have failed");
    } catch (error) {
      expect((error as ValidationError).issues[0]).toMatchObject({ code: "NOT_JSON", params: {} });
    }
  });

  it("reports which schema version an imported file declared", () => {
    try {
      importProjectFile(JSON.stringify({ schemaVersion: 99 }), createRegistry());
      expect.unreachable("the import should have failed");
    } catch (error) {
      expect((error as ValidationError).issues[0]?.params).toEqual({
        reason: "newer",
        fileVersion: 99,
        supportedVersion: 3,
      });
    }
  });
});
