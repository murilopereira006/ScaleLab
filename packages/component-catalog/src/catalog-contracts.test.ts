import {
  architectureSchema,
  ComponentRegistry,
  validateArchitectureGraph,
  requestClassSchema,
  validateRequestClassPaths,
  type AnyNodeDefinition,
} from "@scalelab/application";
import { describe, expect, it } from "vitest";
import {
  MVP_COMPONENT_DEFINITIONS,
  applicationServerDefinition,
  cacheDefinition,
  loadBalancerDefinition,
  messageQueueDefinition,
  physicalServerDefinition,
  sqlDatabaseDefinition,
  trafficGeneratorDefinition,
  workerDefinition,
} from "./index";

describe("MVP component catalog contracts", () => {
  it("contains exactly the eight MVP components", () => {
    expect(MVP_COMPONENT_DEFINITIONS.map((definition) => definition.type).sort()).toEqual([
      "application-server",
      "cache",
      "load-balancer",
      "message-queue",
      "physical-server",
      "sql-database",
      "traffic-generator",
      "worker",
    ]);
  });

  it("registers every definition without type collisions", () => {
    const registry = new ComponentRegistry();

    MVP_COMPONENT_DEFINITIONS.forEach((definition) => {
      registry.register(definition);
    });

    expect(registry.list()).toHaveLength(MVP_COMPONENT_DEFINITIONS.length);
  });

  describe.each(
    MVP_COMPONENT_DEFINITIONS.map((definition) => [definition.type, definition] as const),
  )("%s", (_type, definition) => {
    it("has a default config accepted by its own schema", () => {
      expect(definition.configSchema.safeParse(definition.defaultConfig).success).toBe(true);
    });

    it("rejects a config with an unexpected shape", () => {
      expect(definition.configSchema.safeParse("not an object").success).toBe(false);
    });

    it("declares unique ports with readable names", () => {
      const portIds = definition.ports.map((port) => port.id);

      expect(new Set(portIds).size).toBe(portIds.length);
      definition.ports.forEach((port) => {
        expect(port.name.length).toBeGreaterThan(0);
      });
    });

    it("describes itself for the palette", () => {
      expect(definition.displayName.length).toBeGreaterThan(0);
      expect(definition.description.length).toBeGreaterThan(0);
    });

    it("is simulatable, with the models of both engines bound", () => {
      expect(definition.isSimulatable).toBe(true);
      expect(definition.simulationModel?.analytical.length).toBeGreaterThan(0);
      expect(definition.simulationModel?.discreteEvent.length).toBeGreaterThan(0);
      expect(definition.simulationModel?.documentation).toMatch(/\.md$/);
    });
  });

  it("only offers port kinds that have both a producer and a consumer", () => {
    const portsByKind = new Map<string, Set<string>>();
    MVP_COMPONENT_DEFINITIONS.flatMap((definition) => definition.ports).forEach((port) => {
      const directions = portsByKind.get(port.kind) ?? new Set<string>();
      directions.add(port.direction);
      portsByKind.set(port.kind, directions);
    });

    portsByKind.forEach((directions) => {
      expect([...directions].sort()).toEqual(["input", "output"]);
    });
  });
});

describe("MVP components working together", () => {
  const registry = new ComponentRegistry();
  MVP_COMPONENT_DEFINITIONS.forEach((definition) => {
    registry.register(definition);
  });

  const node = (
    id: string,
    definition: AnyNodeDefinition,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    componentType: definition.type,
    name: id,
    config: definition.defaultConfig,
    ...extra,
  });
  const edge = (source: string, sourcePort: string, target: string, targetPort: string) => ({
    id: `${source}-${target}`,
    sourceNodeId: source,
    sourcePortId: sourcePort,
    targetNodeId: target,
    targetPortId: targetPort,
  });

  const architecture = architectureSchema.parse({
    name: "Web, cache, database and background jobs",
    nodes: [
      node("clients", trafficGeneratorDefinition),
      node("server", physicalServerDefinition),
      node("balancer", loadBalancerDefinition),
      node("api", applicationServerDefinition, { hostId: "server" }),
      node("cache", cacheDefinition),
      node("database", sqlDatabaseDefinition, { hostId: "server" }),
      node("queue", messageQueueDefinition),
      node("worker", workerDefinition),
    ],
    edges: [
      edge("clients", "requests", "balancer", "requests"),
      edge("balancer", "balanced-requests", "api", "requests"),
      edge("api", "cache-lookups", "cache", "lookups"),
      edge("api", "queries", "database", "queries"),
      edge("api", "publish", "queue", "publish"),
      edge("queue", "deliver", "worker", "jobs"),
      edge("worker", "queries", "database", "queries"),
    ],
  });

  it("forms a structurally valid architecture", () => {
    expect(validateArchitectureGraph(architecture, registry)).toEqual([]);
  });

  it("supports synchronous and asynchronous request class paths", () => {
    const requestClasses = [
      requestClassSchema.parse({
        id: "read",
        name: "Read",
        clientTimeoutMs: 1000,
        steps: [
          { nodeId: "api", cpuTimeMs: 4 },
          { nodeId: "cache", cpuTimeMs: 0.1 },
          { nodeId: "database", cpuTimeMs: 2, queryType: "point-read" },
        ],
      }),
      requestClassSchema.parse({
        id: "order",
        name: "Place order",
        clientTimeoutMs: 3000,
        steps: [
          { nodeId: "api", cpuTimeMs: 6 },
          { nodeId: "queue", cpuTimeMs: 0.2 },
          { nodeId: "worker", cpuTimeMs: 30 },
          { nodeId: "database", cpuTimeMs: 5, queryType: "write" },
        ],
      }),
    ];

    expect(validateRequestClassPaths(architecture, requestClasses, registry)).toEqual([]);
  });
});
