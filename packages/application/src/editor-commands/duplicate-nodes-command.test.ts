import { architectureSchema } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft, type ProjectDraft } from "../project-draft";
import { createDuplicateNodesCommand } from "./duplicate-nodes-command";

const node = (id: string, componentType: string, extra: Record<string, unknown> = {}) => ({
  id,
  componentType,
  name: id.toUpperCase(),
  config: { replicas: 1 },
  ...extra,
});
const edge = (id: string, source: string, target: string) => ({
  id,
  sourceNodeId: source,
  sourcePortId: "out",
  targetNodeId: target,
  targetPortId: "in",
  connection: {
    protocol: "grpc",
    latencyMs: 4,
    timeoutMs: 250,
    maxRetries: 2,
    retryBackoff: "fixed",
    retryBackoffBaseMs: 10,
    retryJitterRatio: 0.1,
    propagateDeadline: true,
  },
});

const draft: ProjectDraft = {
  ...createEmptyProjectDraft(),
  architecture: architectureSchema.parse({
    name: "Test",
    nodes: [
      node("server", "physical-server"),
      node("api", "application-server", { hostId: "server" }),
      node("db", "sql-database", { hostId: "server" }),
      node("cache", "cache"),
    ],
    edges: [edge("e1", "api", "db"), edge("e2", "api", "cache")],
  }),
  layout: {
    nodePositions: {
      server: { x: 0, y: 0 },
      api: { x: 40, y: 80 },
      db: { x: 300, y: 80 },
      cache: { x: 700, y: 80 },
    },
  },
};

const idsOf = (result: ProjectDraft) => result.architecture.nodes.map((candidate) => candidate.id);

describe("createDuplicateNodesCommand", () => {
  it("copies a node with a fresh id, a copy name, its config and an offset position", () => {
    const result = createDuplicateNodesCommand(["cache"]).apply(draft);

    const copy = result.architecture.nodes.find((candidate) => candidate.id === "cache-1");
    expect(copy).toMatchObject({
      name: "CACHE (copy)",
      componentType: "cache",
      config: { replicas: 1 },
    });
    expect(result.layout.nodePositions["cache-1"]).toEqual({ x: 748, y: 128 });
  });

  it("keeps the copy nested in the same host when only the child is duplicated", () => {
    const result = createDuplicateNodesCommand(["api"]).apply(draft);

    expect(
      result.architecture.nodes.find((candidate) => candidate.id === "application-server-1")
        ?.hostId,
    ).toBe("server");
  });

  it("nests copies in the copy of the host when both are duplicated", () => {
    const result = createDuplicateNodesCommand(["server", "api", "db"]).apply(draft);

    const copies = result.architecture.nodes.slice(4);
    const hostCopy = copies.find((candidate) => candidate.componentType === "physical-server");
    const childCopies = copies.filter((candidate) => candidate.componentType !== "physical-server");
    expect(childCopies).toHaveLength(2);
    childCopies.forEach((child) => {
      expect(child.hostId).toBe(hostCopy?.id);
    });
  });

  it("duplicates only the connections between selected nodes, with their settings", () => {
    const result = createDuplicateNodesCommand(["api", "db"]).apply(draft);

    const newEdges = result.architecture.edges.slice(2);
    expect(newEdges).toHaveLength(1);
    expect(newEdges[0]).toMatchObject({
      sourceNodeId: "application-server-1",
      targetNodeId: "sql-database-1",
      connection: { protocol: "grpc", maxRetries: 2 },
    });
  });

  it("gives repeated copies distinct names and ids", () => {
    const once = createDuplicateNodesCommand(["cache"]).apply(draft);
    const twice = createDuplicateNodesCommand(["cache"]).apply(once);

    expect(idsOf(twice).slice(4)).toEqual(["cache-1", "cache-2"]);
    expect(twice.architecture.nodes.slice(4).map((candidate) => candidate.name)).toEqual([
      "CACHE (copy)",
      "CACHE (copy 2)",
    ]);
  });

  it("ignores unknown ids and does not mutate the previous draft", () => {
    expect(createDuplicateNodesCommand(["ghost"]).apply(draft)).toBe(draft);

    createDuplicateNodesCommand(["cache"]).apply(draft);
    expect(draft.architecture.nodes).toHaveLength(4);
  });
});
