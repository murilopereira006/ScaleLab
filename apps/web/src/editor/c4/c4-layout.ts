import { calculateLayeredLayout, type LayoutMetrics } from "@scalelab/application";
import { architectureSchema } from "@scalelab/domain";
import type { C4ContextModel } from "./c4-model";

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

/**
 * Places the boxes of the context view by the same layered layout as the canvas: callers on the
 * left, what they call to the right. The result depends only on the model, so a view does not
 * move between renders.
 */
export function layoutContext(model: C4ContextModel): C4Layout {
  const architecture = architectureSchema.parse({
    name: "c4-context",
    systems: [],
    nodes: model.elements.map((element) => ({
      id: element.id,
      componentType: "c4-element",
      name: element.name,
      config: {},
      systemIds: [],
    })),
    edges: model.relationships.map((relationship, index) => ({
      id: `relationship-${String(index)}`,
      sourceNodeId: relationship.sourceId,
      sourcePortId: "out",
      targetNodeId: relationship.targetId,
      targetPortId: "in",
    })),
  });
  const positions = calculateLayeredLayout(architecture, METRICS);
  const boxes = model.elements.map((element): PlacedBox => {
    const position = positions[element.id] ?? { x: 0, y: 0 };
    return { id: element.id, x: position.x + MARGIN, y: position.y + MARGIN };
  });
  return {
    width: Math.max(0, ...boxes.map((box) => box.x + BOX_WIDTH)) + MARGIN,
    height: Math.max(0, ...boxes.map((box) => box.y + BOX_HEIGHT)) + MARGIN,
    boxes,
  };
}
