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
    expect(nodes[0]?.data.isSimulatable).toBe(false);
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
