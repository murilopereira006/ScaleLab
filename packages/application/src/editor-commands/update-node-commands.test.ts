import { architectureSchema } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft } from "../project-draft";
import { createRenameNodeCommand, createUpdateNodeConfigCommand } from "./update-node-commands";

const node = (id: string, config: Record<string, unknown>) => ({
  id,
  componentType: "cache",
  name: id,
  config,
});
const draft = {
  ...createEmptyProjectDraft(),
  architecture: architectureSchema.parse({
    name: "Test",
    nodes: [node("a", { memoryBytes: 1, ttlMs: 5 }), node("b", { memoryBytes: 2 }), node("c", {})],
    edges: [],
  }),
};

describe("createUpdateNodeConfigCommand", () => {
  it("merges the patch into the targeted nodes only", () => {
    const result = createUpdateNodeConfigCommand(["a", "b"], { memoryBytes: 9 }).apply(draft);

    expect(result.architecture.nodes.map((n) => n.config)).toEqual([
      { memoryBytes: 9, ttlMs: 5 },
      { memoryBytes: 9 },
      {},
    ]);
  });

  it("does not mutate the previous draft", () => {
    createUpdateNodeConfigCommand(["a"], { memoryBytes: 9 }).apply(draft);

    expect(draft.architecture.nodes[0]?.config).toEqual({ memoryBytes: 1, ttlMs: 5 });
  });

  it("describes a batch edit differently from a single edit", () => {
    expect(createUpdateNodeConfigCommand(["a"], {}).label).toBe("Edit node settings");
    expect(createUpdateNodeConfigCommand(["a", "b"], {}).label).toBe(
      "Edit settings of selected nodes",
    );
  });
});

describe("createRenameNodeCommand", () => {
  it("renames one node", () => {
    const result = createRenameNodeCommand("b", "Session cache").apply(draft);

    expect(result.architecture.nodes.map((n) => n.name)).toEqual(["a", "Session cache", "c"]);
  });
});
