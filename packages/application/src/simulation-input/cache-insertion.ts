import { ValidationError, interventionSchema, type Intervention } from "@scalelab/domain";
import {
  InterventionLog,
  validateInterventions,
  type SimulationInput,
} from "@scalelab/simulation-core";

/** A place a cache can be added: it will stand between the two components. */
export interface CacheInsertionPoint {
  readonly afterNodeId: string;
  readonly beforeNodeId: string;
}

/** What the new cache is like. The caller chooses it, usually from the defaults of the component. */
export interface NewCacheSettings {
  readonly name: string;
  /** CPU a lookup takes, in milliseconds. */
  readonly cpuTimeMs: number;
  readonly keyspaceSize: number;
  readonly zipfExponent: number;
  readonly itemSizeBytes: number;
  readonly memoryBytes: number;
  readonly ttlMs: number | null;
}

/**
 * Where a cache could be added to this architecture while it runs: every pair of components in
 * which a request class goes from the first to the second and a cache can stand between them.
 * It asks the same validation the run uses, so a point listed here is one the run accepts.
 */
export function listCacheInsertionPoints(
  input: SimulationInput,
  settings: NewCacheSettings,
): readonly CacheInsertionPoint[] {
  const points: CacheInsertionPoint[] = [];
  const seen = new Set<string>();
  for (const requestClass of input.requestClasses) {
    requestClass.steps.forEach((step, index) => {
      for (let caller = index - 1; caller >= 0; caller -= 1) {
        const afterNodeId = requestClass.steps[caller]?.nodeId;
        const key = `${String(afterNodeId)}>${step.nodeId}`;
        if (afterNodeId === undefined || seen.has(key)) {
          continue;
        }
        seen.add(key);
        const point = { afterNodeId, beforeNodeId: step.nodeId };
        if (cacheIssues(input, point, settings, "probe", 0, "probe").length === 0) {
          points.push(point);
        }
      }
    });
  }
  return points;
}

/** An identifier for a new cache that nothing in the architecture uses. */
export function freeCacheNodeId(input: Pick<SimulationInput, "nodes">): string {
  const taken = new Set<string>(input.nodes.map((node) => node.id));
  for (let n = 1; ; n += 1) {
    const candidate = `live-cache-${String(n)}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}

function build(
  point: CacheInsertionPoint,
  settings: NewCacheSettings,
  nodeId: string,
  atVirtualTimeMs: number,
  id: string,
): unknown {
  return {
    id,
    atVirtualTimeMs,
    action: { kind: "add-cache", nodeId, ...point, ...settings },
  };
}

function cacheIssues(
  input: SimulationInput,
  point: CacheInsertionPoint,
  settings: NewCacheSettings,
  id: string,
  atVirtualTimeMs: number,
  nodeId: string,
) {
  const parsed = interventionSchema.safeParse(build(point, settings, nodeId, atVirtualTimeMs, id));
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => ({
      code: "INVALID_CACHE_SETTINGS",
      message: issue.message,
      path: issue.path.map(String),
    }));
  }
  return validateInterventions(input, InterventionLog.from([parsed.data]));
}

/**
 * The intervention that adds a cache at the given virtual time, with an identifier of its own.
 * It throws a `ValidationError` that says what is wrong when the settings are not valid or the
 * cache has no place in the architecture: the same checks the run applies.
 */
export function createAddCacheIntervention(
  input: SimulationInput,
  options: {
    readonly id: string;
    readonly atVirtualTimeMs: number;
    readonly point: CacheInsertionPoint;
    readonly settings: NewCacheSettings;
  },
): Intervention {
  const nodeId = freeCacheNodeId(input);
  const issues = cacheIssues(
    input,
    options.point,
    options.settings,
    options.id,
    options.atVirtualTimeMs,
    nodeId,
  );
  if (issues.length > 0) {
    throw new ValidationError("The cache cannot be added here", issues);
  }
  return interventionSchema.parse(
    build(options.point, options.settings, nodeId, options.atVirtualTimeMs, options.id),
  );
}
