import type { LayoutMetrics } from "@scalelab/application";
import {
  ESTIMATED_NODE_SIZE,
  NESTED_COLUMNS,
  NESTED_COLUMN_SPACING,
  NESTED_ROW_SPACING,
  calculateHostSize,
  calculateNestedOrigin,
} from "./host-nesting";

/** The geometry the automatic layout uses, taken from the canvas so the two always agree. */
export const LAYOUT_METRICS: LayoutMetrics = {
  nodeSize: ESTIMATED_NODE_SIZE,
  layerGap: 120,
  rowGap: 48,
  nestedOrigin: calculateNestedOrigin(),
  nestedColumns: NESTED_COLUMNS,
  nestedColumnSpacing: NESTED_COLUMN_SPACING,
  nestedRowSpacing: NESTED_ROW_SPACING,
  calculateHostSize,
};
