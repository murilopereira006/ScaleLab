import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft, type ProjectDraft } from "../project-draft";
import {
  createAddSystemCommand,
  createRemoveSystemCommand,
  createRenameSystemCommand,
  createSetSystemMembershipCommand,
} from "./system-commands";

function projectWithNodes(): ProjectDraft {
  const empty = createEmptyProjectDraft();
  return {
    ...empty,
    architecture: {
      ...empty.architecture,
      nodes: ["host", "api", "db"].map((id) => ({
        id,
        componentType: "application-server",
        name: id,
        config: {},
        systemIds: [],
      })) as unknown as ProjectDraft["architecture"]["nodes"],
    },
  };
}

describe("system commands", () => {
  it("adds systems with ids that do not repeat", () => {
    const one = createAddSystemCommand("Shop").apply(createEmptyProjectDraft());
    const two = createAddSystemCommand("Billing").apply(one);
    expect(two.architecture.systems.map((system) => [system.id, system.name])).toEqual([
      ["system-1", "Shop"],
      ["system-2", "Billing"],
    ]);
  });

  it("renames a system", () => {
    const draft = createAddSystemCommand("Shop").apply(createEmptyProjectDraft());
    expect(
      createRenameSystemCommand("system-1", "Store").apply(draft).architecture.systems,
    ).toEqual([{ id: "system-1", name: "Store" }]);
  });

  it("puts nodes in several systems and takes them out, whatever their host", () => {
    let draft = createAddSystemCommand("Shop").apply(projectWithNodes());
    draft = createAddSystemCommand("Billing").apply(draft);
    draft = createSetSystemMembershipCommand(["api", "db"], "system-1", true).apply(draft);
    draft = createSetSystemMembershipCommand(["api"], "system-2", true).apply(draft);

    const tags = (id: string) => draft.architecture.nodes.find((n) => n.id === id)?.systemIds;
    expect(tags("api")).toEqual(["system-1", "system-2"]);
    expect(tags("db")).toEqual(["system-1"]);
    expect(tags("host")).toEqual([]);

    draft = createSetSystemMembershipCommand(["api"], "system-1", false).apply(draft);
    expect(tags("api")).toEqual(["system-2"]);
  });

  it("does not tag a node with a system that does not exist, nor twice with the same one", () => {
    let draft = createAddSystemCommand("Shop").apply(projectWithNodes());
    expect(createSetSystemMembershipCommand(["api"], "ghost", true).apply(draft)).toBe(draft);
    draft = createSetSystemMembershipCommand(["api"], "system-1", true).apply(draft);
    draft = createSetSystemMembershipCommand(["api"], "system-1", true).apply(draft);
    expect(draft.architecture.nodes.find((n) => n.id === "api")?.systemIds).toEqual(["system-1"]);
  });

  it("removes a system and its tags, and keeps the nodes", () => {
    let draft = createAddSystemCommand("Shop").apply(projectWithNodes());
    draft = createSetSystemMembershipCommand(["api"], "system-1", true).apply(draft);
    draft = createRemoveSystemCommand("system-1").apply(draft);
    expect(draft.architecture.systems).toEqual([]);
    expect(draft.architecture.nodes.map((node) => node.systemIds)).toEqual([[], [], []]);
    expect(draft.architecture.nodes).toHaveLength(3);
  });
});
