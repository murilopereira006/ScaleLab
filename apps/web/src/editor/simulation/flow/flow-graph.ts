import type { HybridFrame } from "@scalelab/hybrid-engine";

export interface FlowNode {
  readonly id: string;
  readonly name: string;
}

export interface FlowEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
}

export interface PlacedNode extends FlowNode {
  /** Center, in pixels of the canvas. */
  readonly x: number;
  readonly y: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * Places the nodes on a canvas of the given size, keeping the arrangement the user made in the
 * editor. Nodes without a position (or when there is none) go on a row.
 */
export function placeNodes(
  nodes: readonly FlowNode[],
  positions: Readonly<Record<string, Point | undefined>>,
  width: number,
  height: number,
  padding = 48,
): readonly PlacedNode[] {
  const known = nodes.flatMap((node) => {
    const point = positions[node.id];
    return point === undefined ? [] : [{ node, point }];
  });
  if (known.length === 0) {
    const step = (width - 2 * padding) / Math.max(1, nodes.length - 1);
    return nodes.map((node, index) => ({
      ...node,
      x: nodes.length === 1 ? width / 2 : padding + index * step,
      y: height / 2,
    }));
  }
  const xs = known.map((entry) => entry.point.x);
  const ys = known.map((entry) => entry.point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(1, Math.max(...xs) - minX);
  const spanY = Math.max(1, Math.max(...ys) - minY);
  const scale = Math.min((width - 2 * padding) / spanX, (height - 2 * padding) / spanY);
  // Center what was placed.
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  return nodes.map((node, index) => {
    const point = positions[node.id];
    return point === undefined
      ? { ...node, x: padding + (index % 4) * 80, y: height - padding }
      : { ...node, x: offsetX + (point.x - minX) * scale, y: offsetY + (point.y - minY) * scale };
  });
}

/**
 * Requests per second along each connection in the latest step. A frame counts the calls that
 * reached each node, not each connection, so a node with several incoming connections is taken
 * to share its arrivals equally among them: a figure for the animation, not a measurement.
 */
export function edgeFlows(
  frame: HybridFrame | undefined,
  edges: readonly FlowEdge[],
): Readonly<Record<string, number>> {
  const flows: Record<string, number> = {};
  if (frame === undefined) {
    return flows;
  }
  const seconds = Math.max((frame.endMs - frame.startMs) / 1000, Number.EPSILON);
  const inbound = new Map<string, number>();
  for (const edge of edges) {
    inbound.set(edge.to, (inbound.get(edge.to) ?? 0) + 1);
  }
  for (const edge of edges) {
    const target = frame.nodes.find((node) => node.nodeId === edge.to);
    flows[edge.id] =
      target === undefined ? 0 : target.arrivals / seconds / (inbound.get(edge.to) ?? 1);
  }
  return flows;
}
