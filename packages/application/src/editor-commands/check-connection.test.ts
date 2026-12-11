import { architectureSchema, componentTypeIdSchema, portIdSchema } from "@scalelab/domain";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { ComponentRegistry, defineNodeDefinition } from "../component-registry";
import { createEmptyProjectDraft } from "../project-draft";
import { createAddEdgeCommand } from "./add-edge-command";
import { checkConnection } from "./check-connection";

function createRegistry(): ComponentRegistry {
  const registry = new ComponentRegistry();
  const make = (type: string, ports: [string, "input" | "output", "request" | "sql"][]) =>
    defineNodeDefinition({
      type: componentTypeIdSchema.parse(type),
      displayName: type,
      description: type,
      category: "compute",
      ports: ports.map(([id, direction, kind]) => ({
        id: portIdSchema.parse(id),
        name: id,
        direction,
        kind,
      })),
      configSchema: z.object({}),
      defaultConfig: {},
      isSimulatable: false,
    });
  registry.register(
    make("service", [
      ["in", "input", "request"],
      ["out", "output", "request"],
      ["sql-out", "output", "sql"],
    ]),
  );
  registry.register(make("database", [["queries", "input", "sql"]]));
  return registry;
}

const node = (id: string, componentType: string) => ({ id, componentType, name: id, config: {} });
const architecture = architectureSchema.parse({
  name: "Test",
  nodes: [node("a", "service"), node("b", "service"), node("db", "database")],
  edges: [
    { id: "e1", sourceNodeId: "a", sourcePortId: "out", targetNodeId: "b", targetPortId: "in" },
  ],
});
const registry = createRegistry();

const check = (candidate: {
  sourceNodeId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetPortId: string;
}) => checkConnection(architecture, registry, candidate);

describe("checkConnection", () => {
  it("accepts a compatible new connection", () => {
    expect(
      check({
        sourceNodeId: "a",
        sourcePortId: "sql-out",
        targetNodeId: "db",
        targetPortId: "queries",
      }),
    ).toEqual({ isValid: true, portKind: "sql" });
  });

  it("rejects mismatched port kinds with an explanation", () => {
    const result = check({
      sourceNodeId: "a",
      sourcePortId: "out",
      targetNodeId: "db",
      targetPortId: "queries",
    });

    expect(result).toMatchObject({ isValid: false, code: "INCOMPATIBLE_PORT_KINDS" });
    expect(result.isValid ? "" : result.message).toContain("Connect ports of the same kind");
  });

  it("rejects a connection that runs from an input to an output", () => {
    const result = check({
      sourceNodeId: "b",
      sourcePortId: "in",
      targetNodeId: "a",
      targetPortId: "out",
    });

    expect(result).toMatchObject({ isValid: false, code: "WRONG_PORT_DIRECTION" });
  });

  it("rejects connecting a node to itself", () => {
    const result = check({
      sourceNodeId: "a",
      sourcePortId: "out",
      targetNodeId: "a",
      targetPortId: "in",
    });

    expect(result).toMatchObject({ isValid: false, code: "SELF_CONNECTION" });
  });

  it("rejects an existing connection", () => {
    const result = check({
      sourceNodeId: "a",
      sourcePortId: "out",
      targetNodeId: "b",
      targetPortId: "in",
    });

    expect(result).toMatchObject({ isValid: false, code: "DUPLICATE_CONNECTION" });
  });

  it("rejects a connection that would close a loop", () => {
    const result = check({
      sourceNodeId: "b",
      sourcePortId: "out",
      targetNodeId: "a",
      targetPortId: "in",
    });

    expect(result).toMatchObject({ isValid: false, code: "WOULD_CREATE_CYCLE" });
  });

  it("rejects unknown nodes and ports", () => {
    expect(
      check({ sourceNodeId: "ghost", sourcePortId: "out", targetNodeId: "b", targetPortId: "in" }),
    ).toMatchObject({ code: "UNKNOWN_NODE" });
    expect(
      check({ sourceNodeId: "a", sourcePortId: "nope", targetNodeId: "b", targetPortId: "in" }),
    ).toMatchObject({ code: "UNKNOWN_PORT" });
  });
});

describe("createAddEdgeCommand", () => {
  it("adds an edge with a fresh identifier", () => {
    const command = createAddEdgeCommand({
      sourceNodeId: "a",
      sourcePortId: "out",
      targetNodeId: "b",
      targetPortId: "in",
      portKind: "request",
    });
    const draft = { ...createEmptyProjectDraft(), architecture };

    const result = command.apply(command.apply(draft));

    expect(result.architecture.edges.map((edge) => edge.id)).toEqual(["e1", "edge-1", "edge-2"]);
    expect(result.architecture.edges[1]?.connection.protocol).toBe("http");
  });
});
