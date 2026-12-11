import type { Architecture, NodePosition } from "@scalelab/domain";

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Geometry the layout needs. Owned by the canvas so that both agree on sizes. */
export interface LayoutMetrics {
  readonly nodeSize: Size;
  /** Horizontal gap between two columns of units. */
  readonly layerGap: number;
  /** Vertical gap between two units in the same column. */
  readonly rowGap: number;
  /** Where the first nested node sits inside its host, relative to the host's corner. */
  readonly nestedOrigin: NodePosition;
  readonly nestedColumns: number;
  readonly nestedColumnSpacing: number;
  readonly nestedRowSpacing: number;
  /** Size of a host given the offsets of the nodes nested in it. */
  readonly calculateHostSize: (nestedOffsets: readonly NodePosition[]) => Size;
}

interface Unit {
  readonly id: string;
  /** Node ids drawn in the unit: the node itself, or a host followed by its nested nodes. */
  readonly memberIds: readonly string[];
  readonly size: Size;
  readonly nestedOffsets: readonly NodePosition[];
}

const BARYCENTER_SWEEPS = 4;

function buildUnits(architecture: Architecture, metrics: LayoutMetrics): Unit[] {
  const hostIds = new Set<string>(
    architecture.nodes.flatMap((node) => (node.hostId === undefined ? [] : [node.hostId])),
  );
  const existingIds = new Set<string>(architecture.nodes.map((node) => node.id));
  const units: Unit[] = [];

  for (const node of architecture.nodes) {
    const isNestedInHost = node.hostId !== undefined && existingIds.has(node.hostId);
    if (isNestedInHost) {
      continue;
    }
    if (!hostIds.has(node.id)) {
      units.push({ id: node.id, memberIds: [node.id], size: metrics.nodeSize, nestedOffsets: [] });
      continue;
    }
    const nested = architecture.nodes.filter((candidate) => candidate.hostId === node.id);
    const nestedOffsets = nested.map((_child, index) => ({
      x: metrics.nestedOrigin.x + (index % metrics.nestedColumns) * metrics.nestedColumnSpacing,
      y:
        metrics.nestedOrigin.y +
        Math.floor(index / metrics.nestedColumns) * metrics.nestedRowSpacing,
    }));
    units.push({
      id: node.id,
      memberIds: [node.id, ...nested.map((child) => child.id)],
      size: metrics.calculateHostSize(nestedOffsets),
      nestedOffsets,
    });
  }
  return units;
}

/** Longest path layering. Edges that would close a loop between units are ignored. */
function assignLayers(
  units: readonly Unit[],
  connections: readonly (readonly [string, string])[],
): ReadonlyMap<string, number> {
  const predecessors = new Map<string, string[]>();
  for (const [from, to] of connections) {
    predecessors.set(to, [...(predecessors.get(to) ?? []), from]);
  }
  const layers = new Map<string, number>();
  const inProgress = new Set<string>();

  function layerOf(unitId: string): number {
    const known = layers.get(unitId);
    if (known !== undefined) {
      return known;
    }
    inProgress.add(unitId);
    let layer = 0;
    for (const predecessor of predecessors.get(unitId) ?? []) {
      if (!inProgress.has(predecessor)) {
        layer = Math.max(layer, layerOf(predecessor) + 1);
      }
    }
    inProgress.delete(unitId);
    layers.set(unitId, layer);
    return layer;
  }

  units.forEach((unit) => layerOf(unit.id));
  return layers;
}

/** Reduces crossings by placing each unit near the average position of its neighbors. */
function orderLayers(
  columns: string[][],
  connections: readonly (readonly [string, string])[],
): string[][] {
  const neighbors = new Map<string, string[]>();
  for (const [from, to] of connections) {
    neighbors.set(from, [...(neighbors.get(from) ?? []), to]);
    neighbors.set(to, [...(neighbors.get(to) ?? []), from]);
  }
  let ordered = columns.map((column) => [...column]);

  for (let sweep = 0; sweep < BARYCENTER_SWEEPS; sweep += 1) {
    const positions = new Map<string, number>();
    ordered.forEach((column) => {
      column.forEach((unitId, index) => positions.set(unitId, index));
    });
    ordered = ordered.map((column) =>
      column
        .map((unitId, index) => {
          const near = (neighbors.get(unitId) ?? []).flatMap((neighbor) => {
            const position = positions.get(neighbor);
            return position === undefined ? [] : [position];
          });
          const barycenter =
            near.length === 0 ? index : near.reduce((sum, value) => sum + value, 0) / near.length;
          return { unitId, barycenter, index };
        })
        .sort((a, b) => a.barycenter - b.barycenter || a.index - b.index)
        .map((entry) => entry.unitId),
    );
  }
  return ordered;
}

/**
 * Arranges an architecture in columns following the direction of the connections: callers
 * on the left, their dependencies to the right. A host and the nodes nested in it move as one
 * block. Returns absolute positions for every node. Pure and deterministic.
 */
export function calculateLayeredLayout(
  architecture: Architecture,
  metrics: LayoutMetrics,
): Readonly<Record<string, NodePosition>> {
  const units = buildUnits(architecture, metrics);
  const unitIdByNodeId = new Map<string, string>();
  units.forEach((unit) => {
    unit.memberIds.forEach((memberId) => unitIdByNodeId.set(memberId, unit.id));
  });

  const connectionKeys = new Set<string>();
  const connections: (readonly [string, string])[] = [];
  for (const edge of architecture.edges) {
    const from = unitIdByNodeId.get(edge.sourceNodeId);
    const to = unitIdByNodeId.get(edge.targetNodeId);
    if (
      from !== undefined &&
      to !== undefined &&
      from !== to &&
      !connectionKeys.has(`${from}>${to}`)
    ) {
      connectionKeys.add(`${from}>${to}`);
      connections.push([from, to]);
    }
  }

  const layers = assignLayers(units, connections);
  const layerCount = Math.max(-1, ...layers.values()) + 1;
  const columns: string[][] = Array.from({ length: layerCount }, () => []);
  units.forEach((unit) => {
    columns[layers.get(unit.id) ?? 0]?.push(unit.id);
  });
  const orderedColumns = orderLayers(columns, connections);

  const unitsById = new Map(units.map((unit) => [unit.id, unit] as const));
  const columnHeights = orderedColumns.map((column) =>
    column.reduce(
      (height, unitId, index) =>
        height + (unitsById.get(unitId)?.size.height ?? 0) + (index > 0 ? metrics.rowGap : 0),
      0,
    ),
  );
  const tallest = Math.max(0, ...columnHeights);

  const positions: Record<string, NodePosition> = {};
  let columnX = 0;
  orderedColumns.forEach((column, columnIndex) => {
    let unitY = (tallest - (columnHeights[columnIndex] ?? 0)) / 2;
    let columnWidth = 0;
    for (const unitId of column) {
      const unit = unitsById.get(unitId);
      if (unit === undefined) {
        continue;
      }
      const [headId, ...nestedIds] = unit.memberIds;
      if (headId !== undefined) {
        positions[headId] = { x: columnX, y: unitY };
      }
      nestedIds.forEach((nestedId, index) => {
        const offset = unit.nestedOffsets[index];
        if (offset !== undefined) {
          positions[nestedId] = { x: columnX + offset.x, y: unitY + offset.y };
        }
      });
      unitY += unit.size.height + metrics.rowGap;
      columnWidth = Math.max(columnWidth, unit.size.width);
    }
    columnX += columnWidth + metrics.layerGap;
  });

  return positions;
}
