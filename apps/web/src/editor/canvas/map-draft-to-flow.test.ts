import { createEmptyProjectDraft } from "@scalelab/application";
import { architectureSchema } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { componentRegistry } from "../component-registry";
import { mapArchitectureToFlowEdges, mapArchitectureToFlowNodes } from "./map-draft-to-flow";

const architecture = architectureSchema.parse({
  name: "Test",
  nodes: [
    { id: "app", componentType: "application-server", name: "API", config: {} },
    { id: "mystery", componentType: "teleporter", name: "Unknown", config: {} },
  ],
  edges: [
    {
      id: "e1",
      sourceNodeId: "app",
      sourcePortId: "queries",
      targetNodeId: "db",
      targetPortId: "queries",
    },
  ],
});

describe("mapArchitectureToFlowNodes", () => {
  it("resolves display data from the registry and uses the stored position", () => {
    const nodes = mapArchitectureToFlowNodes(
      architecture,
      { app: { x: 40, y: 80 } },
      componentRegistry,
    );

    expect(nodes).toHaveLength(1);
    expect(nodes[0]?.position).toEqual({ x: 40, y: 80 });
    expect(nodes[0]?.data.typeLabel).toBe("Application server");
    expect(nodes[0]).toMatchObject({ data: { isSimulatable: false } });
  });

  it("places nodes without a stored position at the origin", () => {
    const nodes = mapArchitectureToFlowNodes(architecture, {}, componentRegistry);

    expect(nodes[0]?.position).toEqual({ x: 0, y: 0 });
  });

  it("skips nodes of unregistered types instead of crashing", () => {
    const names = mapArchitectureToFlowNodes(architecture, {}, componentRegistry).map(
      (node) => node.data.name,
    );

    expect(names).toEqual(["API"]);
  });

  it("maps an empty draft to an empty canvas", () => {
    const draft = createEmptyProjectDraft();

    expect(mapArchitectureToFlowNodes(draft.architecture, {}, componentRegistry)).toEqual([]);
  });
});

describe("mapArchitectureToFlowEdges", () => {
  it("keeps the port identifiers as handles", () => {
    expect(mapArchitectureToFlowEdges(architecture)).toEqual([
      {
        id: "e1",
        source: "app",
        sourceHandle: "queries",
        target: "db",
        targetHandle: "queries",
        label: "http · 1 ms",
      },
    ]);
  });
});

describe("host nesting", () => {
  const nested = architectureSchema.parse({
    name: "Nested",
    nodes: [
      { id: "app", componentType: "application-server", name: "API", config: {}, hostId: "server" },
      { id: "outside", componentType: "cache", name: "Cache", config: {} },
      { id: "server", componentType: "physical-server", name: "Server", config: {} },
    ],
    edges: [],
  });
  const positions = {
    server: { x: 100, y: 100 },
    app: { x: 150, y: 190 },
    outside: { x: 900, y: 50 },
  };

  it("draws hosts before the nodes they contain", () => {
    const nodes = mapArchitectureToFlowNodes(nested, positions, componentRegistry);

    expect(nodes.map((node) => node.id)).toEqual(["server", "app", "outside"]);
    expect(nodes[0]?.type).toBe("host");
  });

  it("turns the absolute position of a nested node into one relative to its host", () => {
    const nodes = mapArchitectureToFlowNodes(nested, positions, componentRegistry);

    expect(nodes[1]).toMatchObject({ parentId: "server", position: { x: 50, y: 90 } });
  });

  it("keeps absolute positions for nodes outside any host", () => {
    const nodes = mapArchitectureToFlowNodes(nested, positions, componentRegistry);

    expect(nodes[2]?.position).toEqual({ x: 900, y: 50 });
    expect(nodes[2] && "parentId" in nodes[2]).toBe(false);
  });

  it("counts the nested components on the host", () => {
    const nodes = mapArchitectureToFlowNodes(nested, positions, componentRegistry);

    expect(nodes[0]).toMatchObject({ data: { nestedCount: 1 } });
  });

  it("ignores a hostId that does not point to a host", () => {
    const broken = architectureSchema.parse({
      name: "Broken",
      nodes: [
        {
          id: "app",
          componentType: "application-server",
          name: "API",
          config: {},
          hostId: "ghost",
        },
      ],
      edges: [],
    });

    const nodes = mapArchitectureToFlowNodes(broken, { app: { x: 5, y: 6 } }, componentRegistry);

    expect(nodes[0]?.position).toEqual({ x: 5, y: 6 });
  });
});
