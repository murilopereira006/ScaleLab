import { architectureSchema } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { buildContextModel } from "./c4-model";

const node = (id: string, componentType: string, systemIds: string[] = [], hostId?: string) => ({
  id,
  componentType,
  name: id,
  config: {},
  systemIds,
  ...(hostId === undefined ? {} : { hostId }),
});
const edge = (id: string, source: string, target: string) => ({
  id,
  sourceNodeId: source,
  sourcePortId: "out",
  targetNodeId: target,
  targetPortId: "in",
});

const architecture = architectureSchema.parse({
  name: "Shop",
  systems: [
    { id: "shop", name: "Shop" },
    { id: "billing", name: "Billing" },
    { id: "empty", name: "Empty" },
  ],
  nodes: [
    node("users", "traffic-generator"),
    node("web", "application-server", ["shop"], "server"),
    node("pay", "application-server", ["billing"], "server"),
    node("server", "physical-server"),
    node("db", "sql-database", ["shop", "billing"]),
    node("stray", "cache"),
  ],
  edges: [
    edge("e1", "users", "web"),
    edge("e2", "web", "pay"),
    edge("e3", "web", "db"),
    edge("e4", "pay", "db"),
    edge("e5", "web", "stray"),
  ],
});

describe("the context model", () => {
  const model = buildContextModel(architecture);
  const element = (id: string) => model.elements.find((entry) => entry.id === id);
  const relationship = (source: string, target: string) =>
    model.relationships.find((entry) => entry.sourceId === source && entry.targetId === target);

  it("draws clients as people, tags as systems, and the rest as one group that nothing hides", () => {
    expect(element("users")).toMatchObject({ kind: "person", componentCount: 1 });
    expect(element("shop")).toMatchObject({ kind: "system", name: "Shop", componentCount: 2 });
    expect(element("empty")).toMatchObject({ kind: "system", componentCount: 0 });
    // The physical server and the cache are tagged with nothing.
    expect(element("unassigned")).toMatchObject({ kind: "unassigned", componentCount: 2 });
  });

  it("makes a relationship of the connections between two systems, and drops those inside one", () => {
    expect(relationship("users", "shop")?.connectionCount).toBe(1);
    // web -> pay, and web -> db, which is in the billing system too (and in the shop: dropped).
    expect(relationship("shop", "billing")?.connectionCount).toBe(2);
    expect(relationship("billing", "shop")?.connectionCount).toBe(1);
    expect(relationship("shop", "unassigned")?.connectionCount).toBe(1);
    expect(relationship("shop", "shop")).toBeUndefined();
  });

  it("does not depend on which server hosts a component", () => {
    const moved = architectureSchema.parse({
      ...architecture,
      nodes: architecture.nodes.map((entry) => ({ ...entry, hostId: undefined })),
    });
    expect(buildContextModel(moved)).toEqual(model);
  });

  it("has no unassigned group when every component is in a system", () => {
    const tagged = architectureSchema.parse({
      name: "Tagged",
      systems: [{ id: "all", name: "All" }],
      nodes: [node("a", "cache", ["all"])],
      edges: [],
    });
    expect(buildContextModel(tagged).elements.map((entry) => entry.id)).toEqual(["all"]);
  });

  it("ignores a tag of a system that does not exist", () => {
    const stale = architectureSchema.parse({
      name: "Stale",
      systems: [],
      nodes: [node("a", "cache", ["ghost"])],
      edges: [],
    });
    expect(buildContextModel(stale).elements.map((entry) => entry.id)).toEqual(["unassigned"]);
  });

  it("is the same for the same architecture", () => {
    expect(buildContextModel(architecture)).toEqual(model);
  });
});
