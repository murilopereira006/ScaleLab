import type { HybridFrame } from "@scalelab/hybrid-engine";

export interface FlowNode {
  readonly id: string;
  readonly name: string;
  /** The server this component is placed on in the project, if any (its physical grouping). */
  readonly hostId?: string;
  /**
   * Set for a component added during the run: it is not part of the project. It sits on the
   * connection from `afterId` to `beforeId`, which is where the placement looks for it.
   */
  readonly addedLive?: { readonly afterId: string; readonly beforeId: string };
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

/** Size of a component in the coordinates of the editor, for keeping clear of it. */
const EDITOR_NODE = { width: 220, height: 120 } as const;
/** Room kept around a server that groups components. */
const HOST_PADDING = 40;
/** How far from the connection a component added live is first tried, and the steps after it. */
const SIDE_OFFSET = 150;
const SEARCH_STEP = 70;
const SEARCH_RINGS = 12;

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const boxAround = (center: Point): Box => ({
  left: center.x - EDITOR_NODE.width / 2,
  top: center.y - EDITOR_NODE.height / 2,
  right: center.x + EDITOR_NODE.width / 2,
  bottom: center.y + EDITOR_NODE.height / 2,
});

const overlaps = (a: Box, b: Box): boolean =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const contains = (outer: Box, inner: Box): boolean =>
  inner.left >= outer.left &&
  inner.right <= outer.right &&
  inner.top >= outer.top &&
  inner.bottom <= outer.bottom;

/** The region each server holds in the editor: its components, with room around them. */
function hostRegions(
  nodes: readonly FlowNode[],
  positions: Readonly<Record<string, Point | undefined>>,
): ReadonlyMap<string, Box> {
  const regions = new Map<string, Box>();
  for (const node of nodes) {
    const point = positions[node.id];
    if (node.hostId === undefined || point === undefined) {
      continue;
    }
    const box = boxAround(point);
    const known = regions.get(node.hostId);
    regions.set(
      node.hostId,
      known === undefined
        ? box
        : {
            left: Math.min(known.left, box.left),
            top: Math.min(known.top, box.top),
            right: Math.max(known.right, box.right),
            bottom: Math.max(known.bottom, box.bottom),
          },
    );
  }
  const padded = new Map<string, Box>();
  for (const [hostId, box] of regions) {
    padded.set(hostId, {
      left: box.left - HOST_PADDING,
      top: box.top - HOST_PADDING,
      right: box.right + HOST_PADDING,
      bottom: box.bottom + HOST_PADDING,
    });
  }
  return padded;
}

/**
 * Positions, in the coordinates of the editor, for the components added during the run. The
 * project has none for them, and they are never written to it: this is only where the view draws
 * them, worked out from the project's own layout and the order of the interventions, so that a
 * replay draws them in the same places.
 *
 * A component added on a connection goes beside it, near the one that calls it (a little toward
 * the one behind it), where it overlaps no other component. If the caller is placed on a server,
 * the component stays with it: it is kept clear of the servers that are not its caller's.
 */
export function positionAddedNodes(
  nodes: readonly FlowNode[],
  positions: Readonly<Record<string, Point | undefined>>,
): Readonly<Record<string, Point | undefined>> {
  const result: Record<string, Point | undefined> = { ...positions };
  const regions = hostRegions(nodes, positions);
  const taken: Box[] = nodes.flatMap((node) => {
    const point = positions[node.id];
    return point === undefined ? [] : [boxAround(point)];
  });

  for (const node of nodes) {
    if (node.addedLive === undefined || result[node.id] !== undefined) {
      continue;
    }
    const caller = nodes.find((entry) => entry.id === node.addedLive?.afterId);
    const from = result[node.addedLive.afterId];
    const to = result[node.addedLive.beforeId];
    if (from === undefined) {
      continue;
    }
    const along =
      to === undefined
        ? from
        : { x: from.x + (to.x - from.x) * 0.4, y: from.y + (to.y - from.y) * 0.4 };
    const home = caller?.hostId === undefined ? undefined : regions.get(caller.hostId);
    const foreign = [...regions]
      .filter(([hostId]) => hostId !== caller?.hostId)
      .map(([, box]) => box);

    const candidates: Point[] = [];
    for (let ring = 0; ring <= SEARCH_RINGS; ring += 1) {
      const distance = SIDE_OFFSET + ring * SEARCH_STEP;
      // Below the connection first, then above, then further along it, in a fixed order.
      for (const side of [1, -1]) {
        candidates.push({ x: along.x, y: along.y + side * distance });
        candidates.push({ x: along.x + SEARCH_STEP * (ring + 1), y: along.y + side * distance });
        candidates.push({ x: along.x - SEARCH_STEP * (ring + 1), y: along.y + side * distance });
      }
    }
    const fits = (point: Point, needsHome: boolean): boolean => {
      const box = boxAround(point);
      return (
        !taken.some((other) => overlaps(box, other)) &&
        !foreign.some((region) => overlaps(box, region)) &&
        (!needsHome || home === undefined || contains(home, box))
      );
    };
    const chosen = candidates.find((point) => fits(point, true)) ??
      candidates.find((point) => fits(point, false)) ?? { x: along.x, y: along.y + SIDE_OFFSET };
    result[node.id] = chosen;
    taken.push(boxAround(chosen));
  }
  return result;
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
 *
 * A node that only passes requests on, such as a load balancer, records no arrivals of its own.
 * What reaches it is then what it forwards: the connections into it carry the sum of the
 * connections out of it, so the traffic generator does not look idle in front of a balancer.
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
  const memo = new Map<string, number>();
  const visiting = new Set<string>();

  function arrivalsPerSecond(nodeId: string): number {
    const known = memo.get(nodeId);
    if (known !== undefined) {
      return known;
    }
    const recorded = frame?.nodes.find((node) => node.nodeId === nodeId)?.arrivals ?? 0;
    if (recorded > 0 || visiting.has(nodeId)) {
      const rate = recorded / seconds;
      memo.set(nodeId, rate);
      return rate;
    }
    visiting.add(nodeId);
    const forwarded = edges
      .filter((edge) => edge.from === nodeId)
      .reduce((sum, edge) => sum + arrivalsPerSecond(edge.to) / (inbound.get(edge.to) ?? 1), 0);
    visiting.delete(nodeId);
    memo.set(nodeId, forwarded);
    return forwarded;
  }

  for (const edge of edges) {
    flows[edge.id] = arrivalsPerSecond(edge.to) / (inbound.get(edge.to) ?? 1);
  }
  return flows;
}
