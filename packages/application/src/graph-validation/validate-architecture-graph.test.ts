import { architectureSchema, componentTypeIdSchema, portIdSchema } from "@scalelab/domain";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { ComponentRegistry, defineNodeDefinition } from "../component-registry";
import { validateArchitectureGraph } from "./validate-architecture-graph";

const requests = portIdSchema.parse("requests");
const queries = portIdSchema.parse("queries");

function createRegistry(): ComponentRegistry {
  const registry = new ComponentRegistry();
  registry.register(
    defineNodeDefinition({
      type: componentTypeIdSchema.parse("client"),
      displayName: "Client",
      description: "Test client",
      category: "traffic",
      ports: [{ id: requests, name: "Requests", direction: "output", kind: "request" }],
      configSchema: z.object({}),
      defaultConfig: {},
      isSimulatable: false,
    }),
  );
  registry.register(
    defineNodeDefinition({
      type: componentTypeIdSchema.parse("service"),
      displayName: "Service",
      description: "Test service",
      category: "compute",
      ports: [
        { id: requests, name: "Requests", direction: "input", kind: "request" },
        { id: portIdSchema.parse("calls"), name: "Calls", direction: "output", kind: "request" },
        { id: queries, name: "Queries", direction: "output", kind: "sql" },
      ],
      configSchema: z.object({ replicas: z.number().int().positive() }),
      defaultConfig: { replicas: 1 },
      isSimulatable: false,
    }),
  );
  registry.register(
    defineNodeDefinition({
      type: componentTypeIdSchema.parse("database"),
      displayName: "Database",
      description: "Test database",
      category: "storage",
      ports: [{ id: queries, name: "Queries", direction: "input", kind: "sql" }],
      configSchema: z.object({}),
      defaultConfig: {},
      isSimulatable: false,
    }),
  );
  registry.register(
    defineNodeDefinition({
      type: componentTypeIdSchema.parse("server"),
      displayName: "Server",
      description: "Test host",
      category: "infrastructure",
      ports: [],
      configSchema: z.object({}),
      defaultConfig: {},
      isSimulatable: false,
    }),
  );
  return registry;
}

const node = (id: string, componentType: string, extra: Record<string, unknown> = {}) => ({
  id,
  componentType,
  name: id,
  config: componentType === "service" ? { replicas: 1 } : {},
  ...extra,
});

const edge = (
  id: string,
  source: string,
  sourcePort: string,
  target: string,
  targetPort: string,
) => ({
  id,
  sourceNodeId: source,
  sourcePortId: sourcePort,
  targetNodeId: target,
  targetPortId: targetPort,
});

function validate(input: { nodes: unknown[]; edges?: unknown[]; systems?: unknown[] }) {
  const architecture = architectureSchema.parse({
    name: "Test",
    nodes: input.nodes,
    edges: input.edges ?? [],
    systems: input.systems ?? [],
  });
  return validateArchitectureGraph(architecture, createRegistry());
}

const codesOf = (issues: readonly { code: string }[]) => issues.map((issue) => issue.code);

describe("validateArchitectureGraph", () => {
  it("accepts a well formed architecture", () => {
    const issues = validate({
      nodes: [node("c", "client"), node("s", "service"), node("d", "database")],
      edges: [
        edge("e1", "c", "requests", "s", "requests"),
        edge("e2", "s", "queries", "d", "queries"),
      ],
    });

    expect(issues).toEqual([]);
  });

  it("reports duplicate identifiers", () => {
    const issues = validate({ nodes: [node("a", "client"), node("a", "service")] });

    expect(codesOf(issues)).toEqual(["DUPLICATE_ID", "DUPLICATE_ID"]);
  });

  it("reports unknown component types without cascading edge errors", () => {
    const issues = validate({
      nodes: [node("c", "client"), node("x", "teleporter")],
      edges: [edge("e1", "c", "requests", "x", "requests")],
    });

    expect(codesOf(issues)).toEqual(["UNKNOWN_COMPONENT_TYPE"]);
  });

  it("reports an invalid node config with its location", () => {
    const issues = validate({
      nodes: [node("s", "service", { config: { replicas: 0 } })],
    });

    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe("INVALID_NODE_CONFIG");
    expect(issues[0]?.path).toEqual(["nodes", 0, "config", "replicas"]);
  });

  it("reports edges that reference missing nodes", () => {
    const issues = validate({
      nodes: [node("c", "client")],
      edges: [edge("e1", "c", "requests", "ghost", "requests")],
    });

    expect(codesOf(issues)).toEqual(["UNKNOWN_EDGE_NODE"]);
  });

  it("reports unknown ports", () => {
    const issues = validate({
      nodes: [node("c", "client"), node("s", "service")],
      edges: [edge("e1", "c", "requests", "s", "nonexistent")],
    });

    expect(codesOf(issues)).toEqual(["UNKNOWN_PORT"]);
  });

  it("reports connections that run against the port direction", () => {
    const issues = validate({
      nodes: [node("c", "client"), node("s", "service")],
      edges: [edge("e1", "s", "requests", "c", "requests")],
    });

    expect(codesOf(issues)).toContain("WRONG_PORT_DIRECTION");
  });

  it("reports incompatible port kinds", () => {
    const issues = validate({
      nodes: [node("s", "service"), node("d", "database")],
      edges: [edge("e1", "s", "calls", "d", "queries")],
    });

    expect(codesOf(issues)).toEqual(["INCOMPATIBLE_PORT_KINDS"]);
  });

  it("reports dependency cycles", () => {
    const issues = validate({
      nodes: [node("a", "service"), node("b", "service")],
      edges: [edge("e1", "a", "calls", "b", "requests"), edge("e2", "b", "calls", "a", "requests")],
    });

    const cycleIssue = issues.find((issue) => issue.code === "CYCLE_DETECTED");
    expect(cycleIssue?.message).toContain("a -> b -> a");
  });

  it("accepts nesting in an infrastructure node and rejects other hosts", () => {
    const valid = validate({
      nodes: [node("host", "server"), node("s", "service", { hostId: "host" })],
    });
    const invalid = validate({
      nodes: [node("d", "database"), node("s", "service", { hostId: "d" })],
    });

    expect(valid).toEqual([]);
    expect(codesOf(invalid)).toEqual(["INVALID_HOST"]);
  });

  it("reports an unknown host and a node nested in itself", () => {
    const unknownHost = validate({ nodes: [node("s", "service", { hostId: "ghost" })] });
    const selfHost = validate({ nodes: [node("host", "server", { hostId: "host" })] });

    expect(codesOf(unknownHost)).toEqual(["UNKNOWN_HOST"]);
    expect(codesOf(selfHost)).toEqual(["INVALID_HOST"]);
  });

  it("reports tags that point to undeclared systems", () => {
    const issues = validate({
      nodes: [node("s", "service", { systemIds: ["billing"] })],
      systems: [{ id: "shop", name: "Shop" }],
    });

    expect(codesOf(issues)).toEqual(["UNKNOWN_SYSTEM"]);
  });

  it("returns every problem at once instead of stopping at the first", () => {
    const issues = validate({
      nodes: [node("a", "teleporter"), node("a", "client", { systemIds: ["nope"] })],
    });

    expect(codesOf(issues).sort()).toEqual([
      "DUPLICATE_ID",
      "DUPLICATE_ID",
      "UNKNOWN_COMPONENT_TYPE",
      "UNKNOWN_SYSTEM",
    ]);
  });
});
