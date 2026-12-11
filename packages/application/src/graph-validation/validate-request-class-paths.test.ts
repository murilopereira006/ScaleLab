import {
  architectureSchema,
  componentTypeIdSchema,
  portIdSchema,
  requestClassSchema,
} from "@scalelab/domain";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { ComponentRegistry, defineNodeDefinition } from "../component-registry";
import { validateRequestClassPaths } from "./validate-request-class-paths";

function createRegistry(): ComponentRegistry {
  const registry = new ComponentRegistry();
  const categories = [
    ["client", "traffic"],
    ["balancer", "networking"],
    ["service", "compute"],
    ["database", "storage"],
  ] as const;
  for (const [type, category] of categories) {
    registry.register(
      defineNodeDefinition({
        type: componentTypeIdSchema.parse(type),
        displayName: type,
        description: type,
        category,
        ports: [{ id: portIdSchema.parse("p"), name: "p", direction: "input", kind: "request" }],
        configSchema: z.object({}),
        defaultConfig: {},
        isSimulatable: false,
      }),
    );
  }
  return registry;
}

const node = (id: string, componentType: string) => ({ id, componentType, name: id, config: {} });
const edge = (source: string, target: string) => ({
  id: `${source}-${target}`,
  sourceNodeId: source,
  sourcePortId: "p",
  targetNodeId: target,
  targetPortId: "p",
});

// client -> balancer -> service -> database and cache, plus an unconnected "orphan" service.
const architecture = architectureSchema.parse({
  name: "Test",
  nodes: [
    node("client", "client"),
    node("balancer", "balancer"),
    node("service", "service"),
    node("database", "database"),
    node("orphan", "service"),
    node("cache", "database"),
  ],
  edges: [
    edge("client", "balancer"),
    edge("balancer", "service"),
    edge("service", "database"),
    edge("service", "cache"),
  ],
});

function createRequestClass(id: string, nodeIds: string[]) {
  return requestClassSchema.parse({
    id,
    name: id,
    clientTimeoutMs: 1000,
    steps: nodeIds.map((nodeId) => ({ nodeId, cpuTimeMs: 1 })),
  });
}

const validate = (...requestClasses: ReturnType<typeof createRequestClass>[]) =>
  validateRequestClassPaths(architecture, requestClasses, createRegistry());
const codesOf = (issues: readonly { code: string }[]) => issues.map((issue) => issue.code);

describe("validateRequestClassPaths", () => {
  it("accepts a path that crosses a transparent load balancer", () => {
    expect(validate(createRequestClass("read", ["service", "database"]))).toEqual([]);
  });

  it("reports steps that target unknown nodes", () => {
    const issues = validate(createRequestClass("read", ["service", "ghost"]));

    expect(codesOf(issues)).toEqual(["UNKNOWN_STEP_NODE"]);
  });

  it("reports an entry that no traffic generator reaches", () => {
    const issues = validate(createRequestClass("read", ["orphan"]));

    expect(codesOf(issues)).toEqual(["ENTRY_NOT_REACHABLE"]);
  });

  it("reports a step that no earlier step is connected to", () => {
    const issues = validate(createRequestClass("read", ["service", "orphan"]));

    expect(codesOf(issues)).toEqual(["PATH_NOT_CONNECTED"]);
  });

  it("accepts cache-aside, where an earlier step calls both of the following steps", () => {
    const issues = validate(createRequestClass("read", ["service", "cache", "database"]));

    expect(issues).toEqual([]);
  });

  it("does not let a path run against the direction of the edges", () => {
    const issues = validate(createRequestClass("read", ["database", "service"]));

    expect(codesOf(issues)).toContain("ENTRY_NOT_REACHABLE");
    expect(codesOf(issues)).toContain("PATH_NOT_CONNECTED");
  });

  it("does not skip a non transparent node", () => {
    const issues = validate(createRequestClass("read", ["balancer", "database"]));

    expect(codesOf(issues)).toEqual(["PATH_NOT_CONNECTED"]);
  });

  it("reports duplicate request class identifiers", () => {
    const issues = validate(
      createRequestClass("read", ["service"]),
      createRequestClass("read", ["service", "database"]),
    );

    expect(codesOf(issues)).toEqual(["DUPLICATE_ID"]);
  });

  it("reports an architecture without any traffic generator", () => {
    const withoutClient = architectureSchema.parse({
      name: "No client",
      nodes: [node("service", "service")],
      edges: [],
    });

    const issues = validateRequestClassPaths(
      withoutClient,
      [createRequestClass("read", ["service"])],
      createRegistry(),
    );

    expect(codesOf(issues)).toEqual(["ENTRY_NOT_REACHABLE"]);
  });
});
