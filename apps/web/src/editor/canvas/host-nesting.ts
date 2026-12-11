export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface HostBounds extends Point, Size {
  readonly hostId: string;
}

export const HOST_MIN_SIZE: Size = { width: 560, height: 380 };
/** Used before React Flow has measured a node. */
export const ESTIMATED_NODE_SIZE: Size = { width: 240, height: 300 };

/** Arrangement of the nodes nested in a host: a grid with this many columns. */
export const NESTED_COLUMNS = 2;
export const NESTED_COLUMN_SPACING = 260;
export const NESTED_ROW_SPACING = 320;
const HOST_PADDING = 32;
/** Room kept above nested nodes for the host's own title. */
const HOST_HEADER_HEIGHT = 72;

/** A host grows to fit the nodes nested in it; it never shrinks below its minimum size. */
export function calculateHostSize(nestedOffsets: readonly Point[]): Size {
  const rightEdges = nestedOffsets.map((offset) => offset.x + ESTIMATED_NODE_SIZE.width);
  const bottomEdges = nestedOffsets.map((offset) => offset.y + ESTIMATED_NODE_SIZE.height);
  return {
    width: Math.max(HOST_MIN_SIZE.width, ...rightEdges.map((edge) => edge + HOST_PADDING)),
    height: Math.max(HOST_MIN_SIZE.height, ...bottomEdges.map((edge) => edge + HOST_PADDING)),
  };
}

/** Where nested nodes start inside a host, below its title. */
export function calculateNestedOrigin(): Point {
  return { x: HOST_PADDING, y: HOST_HEADER_HEIGHT };
}

/** Host whose area contains the point, preferring the one drawn last when areas overlap. */
export function findHostAtPoint(point: Point, hosts: readonly HostBounds[]): string | null {
  const containing = hosts.filter(
    (host) =>
      point.x >= host.x &&
      point.x <= host.x + host.width &&
      point.y >= host.y &&
      point.y <= host.y + host.height,
  );
  return containing.at(-1)?.hostId ?? null;
}

export function toAbsolutePosition(relative: Point, hostPosition: Point): Point {
  return { x: relative.x + hostPosition.x, y: relative.y + hostPosition.y };
}

export function toRelativePosition(absolute: Point, hostPosition: Point): Point {
  return { x: absolute.x - hostPosition.x, y: absolute.y - hostPosition.y };
}

export function calculateCenter(position: Point, size: Size): Point {
  return { x: position.x + size.width / 2, y: position.y + size.height / 2 };
}
