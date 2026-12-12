import type { Edge } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import type { ArchitectureFlowNode } from "../nodes";
import { isSameFlowEdge, isSameFlowNode, reuseUnchanged } from "./reuse-unchanged";

const ports: readonly unknown[] = [];
const node = (id: string, overrides: Record<string, unknown> = {}): ArchitectureFlowNode =>
  ({
    id,
    type: "component",
    position: { x: 0, y: 0 },
    data: { name: id, componentType: "cache", typeLabel: "Cache", ports },
    ...overrides,
  }) as unknown as ArchitectureFlowNode;
const dataOf = (value: ArchitectureFlowNode): Record<string, unknown> => value.data;

describe("keeping what did not change", () => {
  it("gives back the previous object for an element that is the same, and the new one for the rest", () => {
    const a = node("a");
    const b = node("b");
    const previous = new Map([
      ["a", a],
      ["b", b],
    ]);
    const next = reuseUnchanged(
      previous,
      [node("a"), node("b", { position: { x: 5, y: 0 } }), node("c")],
      isSameFlowNode,
    );
    expect(next[0]).toBe(a);
    expect(next[1]).not.toBe(b);
    expect(next[1]?.position.x).toBe(5);
    expect(next[2]?.id).toBe("c");
  });

  it("sees a change of selection, dragging, size, parent and data", () => {
    const base = node("a");
    for (const changed of [
      node("a", { selected: true }),
      node("a", { dragging: true }),
      node("a", { measured: { width: 10, height: 10 } }),
      node("a", { parentId: "host" }),
      node("a", { data: { ...dataOf(base), name: "renamed" } }),
      node("a", {
        data: { ...dataOf(base), estimate: { resource: "cpu", utilization: 0.5, status: "ok" } },
      }),
    ]) {
      expect(isSameFlowNode(base, changed)).toBe(false);
    }
    expect(isSameFlowNode(base, node("a"))).toBe(true);
  });

  it("treats an estimate with the same figures as the same", () => {
    const estimate = { resource: "cpu", utilization: 0.5, status: "ok" } as const;
    const before = node("a", { data: { ...dataOf(node("a")), estimate: { ...estimate } } });
    const after = node("a", { data: { ...dataOf(node("a")), estimate: { ...estimate } } });
    expect(isSameFlowNode(before, after)).toBe(true);
  });

  it("compares edges by what they connect, say and whether they are selected", () => {
    const edge: Edge = { id: "e", source: "a", target: "b", label: "http · 1 ms" };
    expect(isSameFlowEdge(edge, { ...edge })).toBe(true);
    expect(isSameFlowEdge(edge, { ...edge, selected: true })).toBe(false);
    expect(isSameFlowEdge(edge, { ...edge, target: "c" })).toBe(false);
    expect(isSameFlowEdge(edge, { ...edge, label: "http · 2 ms" })).toBe(false);
  });
});
