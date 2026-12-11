import fc from "fast-check";
import { architectureSchema } from "@scalelab/domain";
import { describe, expect, it } from "vitest";
import { createEmptyProjectDraft } from "../project-draft";
import { createAutoLayoutCommand } from "./auto-layout-command";
import { calculateLayeredLayout, type LayoutMetrics } from "./layered-layout";

const metrics: LayoutMetrics = {
  nodeSize: { width: 200, height: 100 },
  layerGap: 50,
  rowGap: 20,
  nestedOrigin: { x: 10, y: 30 },
  nestedColumns: 2,
  nestedColumnSpacing: 220,
  nestedRowSpacing: 120,
  calculateHostSize: (offsets) => ({
    width: Math.max(300, ...offsets.map((offset) => offset.x + 210)),
    height: Math.max(200, ...offsets.map((offset) => offset.y + 110)),
  }),
};

const node = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  componentType: "service",
  name: id,
  config: {},
  ...extra,
});
const edge = (source: string, target: string) => ({
  id: `${source}-${target}`,
  sourceNodeId: source,
  sourcePortId: "out",
  targetNodeId: target,
  targetPortId: "in",
});
const architectureOf = (nodes: unknown[], edges: unknown[] = []) =>
  architectureSchema.parse({ name: "T", nodes, edges });

describe("calculateLayeredLayout", () => {
  it("returns nothing for an empty architecture", () => {
    expect(calculateLayeredLayout(architectureOf([]), metrics)).toEqual({});
  });

  it("places callers to the left of their dependencies", () => {
    const layout = calculateLayeredLayout(
      architectureOf(
        [node("db"), node("api"), node("client")],
        [edge("client", "api"), edge("api", "db")],
      ),
      metrics,
    );

    expect(layout["client"]?.x).toBeLessThan(layout["api"]?.x ?? 0);
    expect(layout["api"]?.x).toBeLessThan(layout["db"]?.x ?? 0);
  });

  it("puts a node after the deepest of its callers", () => {
    const layout = calculateLayeredLayout(
      architectureOf(
        [node("a"), node("b"), node("c")],
        [edge("a", "b"), edge("b", "c"), edge("a", "c")],
      ),
      metrics,
    );

    expect(layout["c"]?.x).toBeGreaterThan(layout["b"]?.x ?? 0);
  });

  it("stacks unconnected nodes in one column without overlap", () => {
    const layout = calculateLayeredLayout(
      architectureOf([node("a"), node("b"), node("c")]),
      metrics,
    );

    const ys = ["a", "b", "c"].map((id) => layout[id]?.y ?? 0).sort((x, y) => x - y);
    expect(ys[1] ?? 0).toBeGreaterThanOrEqual(
      (ys[0] ?? 0) + metrics.nodeSize.height + metrics.rowGap,
    );
    expect(ys[2] ?? 0).toBeGreaterThanOrEqual(
      (ys[1] ?? 0) + metrics.nodeSize.height + metrics.rowGap,
    );
  });

  it("keeps nested nodes inside their host", () => {
    const layout = calculateLayeredLayout(
      architectureOf([
        node("host"),
        node("a", { hostId: "host" }),
        node("b", { hostId: "host" }),
        node("c", { hostId: "host" }),
      ]),
      metrics,
    );

    const host = layout["host"];
    const size = metrics.calculateHostSize([
      { x: 10, y: 30 },
      { x: 230, y: 30 },
      { x: 10, y: 150 },
    ]);
    for (const id of ["a", "b", "c"]) {
      const child = layout[id];
      expect(child?.x).toBeGreaterThanOrEqual(host?.x ?? 0);
      expect(child?.y).toBeGreaterThanOrEqual(host?.y ?? 0);
      expect((child?.x ?? 0) + metrics.nodeSize.width).toBeLessThanOrEqual(
        (host?.x ?? 0) + size.width,
      );
      expect((child?.y ?? 0) + metrics.nodeSize.height).toBeLessThanOrEqual(
        (host?.y ?? 0) + size.height,
      );
    }
  });

  it("orders hosts by the connections of the nodes inside them", () => {
    const layout = calculateLayeredLayout(
      architectureOf(
        [node("h1"), node("h2"), node("a", { hostId: "h1" }), node("b", { hostId: "h2" })],
        [edge("a", "b")],
      ),
      metrics,
    );

    expect(layout["h1"]?.x).toBeLessThan(layout["h2"]?.x ?? 0);
  });

  it("copes with a loop between hosts", () => {
    const layout = calculateLayeredLayout(
      architectureOf(
        [
          node("h1"),
          node("h2"),
          node("a", { hostId: "h1" }),
          node("b", { hostId: "h2" }),
          node("c", { hostId: "h1" }),
        ],
        [edge("a", "b"), edge("b", "c")],
      ),
      metrics,
    );

    expect(Object.keys(layout).sort()).toEqual(["a", "b", "c", "h1", "h2"]);
  });

  it("is deterministic", () => {
    const architecture = architectureOf(
      [node("a"), node("b"), node("c")],
      [edge("a", "c"), edge("b", "c")],
    );

    expect(calculateLayeredLayout(architecture, metrics)).toEqual(
      calculateLayeredLayout(architecture, metrics),
    );
  });

  it("positions every node of any acyclic architecture, with no overlap between free nodes", () => {
    const acyclic = fc.integer({ min: 1, max: 12 }).chain((count) =>
      fc
        .array(fc.tuple(fc.nat({ max: count - 1 }), fc.nat({ max: count - 1 })), { maxLength: 20 })
        .map((pairs) => ({
          count,
          edges: pairs.filter(([from, to]) => from < to),
        })),
    );

    fc.assert(
      fc.property(acyclic, ({ count, edges }) => {
        const ids = Array.from({ length: count }, (_, index) => `n${index}`);
        const architecture = architectureOf(
          ids.map((id) => node(id)),
          edges.map(([from, to]) => edge(`n${from}`, `n${to}`)),
        );

        const layout = calculateLayeredLayout(architecture, metrics);

        expect(Object.keys(layout)).toHaveLength(count);
        for (const [from, to] of edges) {
          expect(layout[`n${from}`]?.x).toBeLessThan(layout[`n${to}`]?.x ?? 0);
        }
        for (const first of ids) {
          for (const second of ids) {
            const a = layout[first];
            const b = layout[second];
            if (first >= second || a === undefined || b === undefined) {
              continue;
            }
            const overlaps =
              Math.abs(a.x - b.x) < metrics.nodeSize.width &&
              Math.abs(a.y - b.y) < metrics.nodeSize.height;
            expect(overlaps).toBe(false);
          }
        }
      }),
    );
  });
});

describe("createAutoLayoutCommand", () => {
  it("writes the calculated positions to the layout", () => {
    const draft = {
      ...createEmptyProjectDraft(),
      architecture: architectureOf([node("a"), node("b")], [edge("a", "b")]),
    };

    const result = createAutoLayoutCommand(metrics).apply(draft);

    expect(result.layout.nodePositions["a"]).toEqual({ x: 0, y: 0 });
    expect(result.layout.nodePositions["b"]).toEqual({ x: 250, y: 0 });
  });
});
