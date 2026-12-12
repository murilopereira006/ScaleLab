/**
 * Small helpers to write a template as a diagram: components with a position on the canvas, and
 * connections between ports. They only produce plain data; the template checks it when it is
 * defined, and the catalog checks it against the components when the tests run.
 */

export interface NodeSpec {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly config: Readonly<Record<string, unknown>>;
  readonly x: number;
  readonly y: number;
  /** The server that hosts the component, when it is nested in one. */
  readonly hostId?: string;
  readonly systems?: readonly string[];
}

export function node(spec: NodeSpec) {
  return {
    id: spec.id,
    componentType: spec.type,
    name: spec.name,
    config: spec.config,
    ...(spec.hostId === undefined ? {} : { hostId: spec.hostId }),
    systemIds: spec.systems ?? [],
  };
}

export function edge(
  id: string,
  source: readonly [nodeId: string, portId: string],
  target: readonly [nodeId: string, portId: string],
) {
  return {
    id,
    sourceNodeId: source[0],
    sourcePortId: source[1],
    targetNodeId: target[0],
    targetPortId: target[1],
  };
}

export function positionsOf(specs: readonly NodeSpec[]) {
  return {
    nodePositions: Object.fromEntries(specs.map((spec) => [spec.id, { x: spec.x, y: spec.y }])),
  };
}

export function step(
  nodeId: string,
  cpuTimeMs: number,
  extra: {
    readonly diskIops?: number;
    readonly queryType?: "point-read" | "range-read" | "write";
  } = {},
) {
  return {
    nodeId,
    cpuTimeMs,
    diskIops: extra.diskIops ?? 0,
    ...(extra.queryType === undefined ? {} : { queryType: extra.queryType }),
  };
}

export function constantWorkload(classId: string, requestsPerSecond: number, durationMs = 60_000) {
  return {
    profile: { kind: "constant" as const, requestsPerSecond },
    durationMs,
    classMix: [{ requestClassId: classId, weight: 1 }],
    arrivalModel: "poisson" as const,
  };
}
