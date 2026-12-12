import { calculateLayeredLayout, type LayoutMetrics } from "@scalelab/application";
import { architectureSchema } from "@scalelab/domain";
import type { C4ContainersModel, C4ContextModel } from "./c4-model";

export const BOX_WIDTH = 200;
export const BOX_HEIGHT = 84;
const MARGIN = 24;

const METRICS: LayoutMetrics = {
  nodeSize: { width: BOX_WIDTH, height: BOX_HEIGHT },
  layerGap: 96,
  rowGap: 40,
  nestedOrigin: { x: 0, y: 0 },
  nestedColumns: 1,
  nestedColumnSpacing: 0,
  nestedRowSpacing: 0,
  calculateHostSize: () => ({ width: BOX_WIDTH, height: BOX_HEIGHT }),
};

export interface PlacedBox {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export interface C4Layout {
  readonly width: number;
  readonly height: number;
  readonly boxes: readonly PlacedBox[];
}

/** Positions of boxes by the layered layout, from the origin, and the size they take. */
function layoutFlat(
  ids: readonly string[],
  connections: readonly (readonly [string, string])[],
): { positions: ReadonlyMap<string, { x: number; y: number }>; width: number; height: number } {
  const architecture = architectureSchema.parse({
    name: "c4-layout",
    systems: [],
    nodes: ids.map((id) => ({
      id,
      componentType: "c4-element",
      name: id,
      config: {},
      systemIds: [],
    })),
    edges: connections.map(([source, target], index) => ({
      id: `relationship-${String(index)}`,
      sourceNodeId: source,
      sourcePortId: "out",
      targetNodeId: target,
      targetPortId: "in",
    })),
  });
  const raw = calculateLayeredLayout(architecture, METRICS);
  const positions = new Map(ids.map((id) => [id, raw[id] ?? { x: 0, y: 0 }]));
  const all = [...positions.values()];
  return {
    positions,
    width: Math.max(0, ...all.map((position) => position.x + BOX_WIDTH)),
    height: Math.max(0, ...all.map((position) => position.y + BOX_HEIGHT)),
  };
}

/**
 * Places the boxes of the context view by the same layered layout as the canvas: callers on the
 * left, what they call to the right. The result depends only on the model, so a view does not
 * move between renders.
 */
export function layoutContext(model: C4ContextModel): C4Layout {
  const flat = layoutFlat(
    model.elements.map((element) => element.id),
    model.relationships.map((relationship) => [relationship.sourceId, relationship.targetId]),
  );
  const boxes = model.elements.map((element): PlacedBox => {
    const position = flat.positions.get(element.id) ?? { x: 0, y: 0 };
    return { id: element.id, x: position.x + MARGIN, y: position.y + MARGIN };
  });
  return { width: flat.width + 2 * MARGIN, height: flat.height + 2 * MARGIN, boxes };
}

const BOUNDARY_PADDING = 20;
const BOUNDARY_TITLE = 28;
const COLUMN_GAP = 80;

export interface PlacedBoundary {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ContainersLayout extends C4Layout {
  readonly boundaries: readonly PlacedBoundary[];
}

/**
 * Places the containers view: people and collapsed systems in a column on the left, the expanded
 * systems stacked on the right, each with its components laid out inside its boundary.
 */
export function layoutContainers(model: C4ContainersModel): ContainersLayout {
  const boxes: PlacedBox[] = [];
  const boundaries: PlacedBoundary[] = [];

  let outsideY = MARGIN;
  for (const element of model.outside) {
    boxes.push({ id: element.id, x: MARGIN, y: outsideY });
    outsideY += BOX_HEIGHT + METRICS.rowGap;
  }
  const columnX = model.outside.length === 0 ? MARGIN : MARGIN + BOX_WIDTH + COLUMN_GAP;

  let y = MARGIN;
  let right = columnX;
  for (const boundary of model.boundaries) {
    const ids = boundary.containers.map((container) => container.id);
    const inside = new Set(ids);
    const flat = layoutFlat(
      ids,
      model.relationships
        .filter((entry) => inside.has(entry.sourceId) && inside.has(entry.targetId))
        .map((entry): [string, string] => [entry.sourceId, entry.targetId]),
    );
    const width = Math.max(flat.width, BOX_WIDTH) + 2 * BOUNDARY_PADDING;
    const height = flat.height + 2 * BOUNDARY_PADDING + BOUNDARY_TITLE;
    boundaries.push({ id: boundary.id, x: columnX, y, width, height });
    for (const id of ids) {
      const position = flat.positions.get(id) ?? { x: 0, y: 0 };
      boxes.push({
        id,
        x: columnX + BOUNDARY_PADDING + position.x,
        y: y + BOUNDARY_PADDING + BOUNDARY_TITLE + position.y,
      });
    }
    right = Math.max(right, columnX + width);
    y += height + METRICS.rowGap;
  }
  return {
    width: right + MARGIN,
    height: Math.max(outsideY, y) - METRICS.rowGap + MARGIN,
    boxes,
    boundaries,
  };
}
