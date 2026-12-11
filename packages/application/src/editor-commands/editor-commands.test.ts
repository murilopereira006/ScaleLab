import { describe, expect, it } from "vitest";
import { componentTypeIdSchema, portIdSchema } from "@scalelab/domain";
import { z } from "zod";
import { defineNodeDefinition } from "../component-registry";
import { createEmptyProjectDraft } from "../project-draft";
import { createAddNodeCommand } from "./add-node-command";
import { composeCommands } from "./compose-commands";
import { createSetNodeHostCommand } from "./set-node-host-command";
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

describe("host nesting commands", () => {
  const withHostAndChild = () => {
    const base = createEmptyProjectDraft();
    const server = {
      ...definition,
      type: componentTypeIdSchema.parse("physical-server"),
      displayName: "Server",
    };
    const afterHost = createAddNodeCommand({ definition: server, position: { x: 0, y: 0 } }).apply(
      base,
    );
    return createAddNodeCommand({
      definition,
      position: { x: 50, y: 60 },
      hostId: "physical-server-1",
    }).apply(afterHost);
  };

  it("creates a node already nested in the host it was dropped on", () => {
    const draft = withHostAndChild();

    expect(draft.architecture.nodes[1]?.hostId).toBe("physical-server-1");
  });

  it("moves nested nodes together with their host", () => {
    const moved = createMoveNodesCommand({ "physical-server-1": { x: 100, y: 200 } }).apply(
      withHostAndChild(),
    );

    expect(moved.layout.nodePositions["physical-server-1"]).toEqual({ x: 100, y: 200 });
    expect(moved.layout.nodePositions["cache-1"]).toEqual({ x: 150, y: 260 });
  });

  it("does not shift a nested node that is moved on its own in the same action", () => {
    const moved = createMoveNodesCommand({
      "physical-server-1": { x: 100, y: 200 },
      "cache-1": { x: 7, y: 8 },
    }).apply(withHostAndChild());

    expect(moved.layout.nodePositions["cache-1"]).toEqual({ x: 7, y: 8 });
  });

  it("nests and un-nests a node without touching its position", () => {
    const nested = withHostAndChild();

    const free = createSetNodeHostCommand("cache-1", null).apply(nested);
    const again = createSetNodeHostCommand("cache-1", "physical-server-1").apply(free);

    expect(free.architecture.nodes[1] && "hostId" in free.architecture.nodes[1]).toBe(false);
    expect(again.architecture.nodes[1]?.hostId).toBe("physical-server-1");
    expect(again.layout.nodePositions["cache-1"]).toEqual({ x: 50, y: 60 });
  });

  it("undoes composed commands as one action", () => {
    const draft = createEmptyProjectDraft();
    const composed = composeCommands("Two steps", [
      createAddNodeCommand({ definition, position: { x: 0, y: 0 } }),
      createAddNodeCommand({ definition, position: { x: 9, y: 9 } }),
    ]);

    expect(composed.apply(draft).architecture.nodes).toHaveLength(2);
    expect(composed.label).toBe("Two steps");
  });
});
