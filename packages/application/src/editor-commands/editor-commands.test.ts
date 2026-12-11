import { describe, expect, it } from "vitest";
import { componentTypeIdSchema, portIdSchema } from "@scalelab/domain";
import { z } from "zod";
import { defineNodeDefinition } from "../component-registry";
import { createEmptyProjectDraft } from "../project-draft";
import { createAddNodeCommand } from "./add-node-command";
import { createMoveNodesCommand } from "./move-nodes-command";
import { createUniqueId, createUniqueName } from "./unique-names";

const definition = defineNodeDefinition({
  type: componentTypeIdSchema.parse("cache"),
  displayName: "Cache",
  description: "A cache",
  category: "storage",
  ports: [
    { id: portIdSchema.parse("lookups"), name: "Lookups", direction: "input", kind: "cache" },
  ],
  configSchema: z.object({ memoryBytes: z.number() }),
  defaultConfig: { memoryBytes: 1024 },
  isSimulatable: false,
});

describe("unique names", () => {
  it("picks the smallest free counter", () => {
    expect(createUniqueId("cache", ["cache-1", "cache-3"])).toBe("cache-2");
    expect(createUniqueName("Cache", ["Cache 1"])).toBe("Cache 2");
  });

  it("starts at one", () => {
    expect(createUniqueId("cache", [])).toBe("cache-1");
  });
});

describe("createAddNodeCommand", () => {
  it("adds a node with the default config and stores its position", () => {
    const draft = createAddNodeCommand({ definition, position: { x: 10, y: 20 } }).apply(
      createEmptyProjectDraft(),
    );

    const [node] = draft.architecture.nodes;
    expect(node?.id).toBe("cache-1");
    expect(node?.name).toBe("Cache 1");
    expect(node?.config).toEqual({ memoryBytes: 1024 });
    expect(draft.layout.nodePositions["cache-1"]).toEqual({ x: 10, y: 20 });
  });

  it("gives each new node a distinct id and name", () => {
    const command = createAddNodeCommand({ definition, position: { x: 0, y: 0 } });

    const draft = command.apply(command.apply(createEmptyProjectDraft()));

    expect(draft.architecture.nodes.map((node) => node.id)).toEqual(["cache-1", "cache-2"]);
    expect(draft.architecture.nodes.map((node) => node.name)).toEqual(["Cache 1", "Cache 2"]);
  });

  it("does not mutate the previous draft", () => {
    const before = createEmptyProjectDraft();

    createAddNodeCommand({ definition, position: { x: 0, y: 0 } }).apply(before);

    expect(before.architecture.nodes).toEqual([]);
    expect(before.layout.nodePositions).toEqual({});
  });
});

describe("createMoveNodesCommand", () => {
  it("updates the positions of existing nodes only", () => {
    const withNode = createAddNodeCommand({ definition, position: { x: 0, y: 0 } }).apply(
      createEmptyProjectDraft(),
    );

    const moved = createMoveNodesCommand({
      "cache-1": { x: 5, y: 6 },
      ghost: { x: 1, y: 1 },
    }).apply(withNode);

    expect(moved.layout.nodePositions).toEqual({ "cache-1": { x: 5, y: 6 } });
  });
});
