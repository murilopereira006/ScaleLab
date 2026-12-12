import type { Intervention, ValidationIssue } from "@scalelab/domain";
import type { SimulationInput } from "../contracts";
import { GraphIndex } from "../graph/graph-index";
import { buildCallTree } from "../graph/call-tree";

/**
 * The changes made to a run while it goes on, in the order they take effect. A run is described
 * completely by its seed and this log: the same pair gives the same result. Entries are ordered
 * by virtual time, and entries at the same time keep the order they were added in, so there is
 * never a tie to break by chance. The log is never changed: adding an entry gives a new log.
 */
export class InterventionLog {
  private constructor(private readonly sorted: readonly Intervention[]) {}

  static readonly empty = new InterventionLog([]);

  /** Builds a log from entries in any order. */
  static from(interventions: readonly Intervention[]): InterventionLog {
    const indexed = interventions.map((intervention, index) => ({ intervention, index }));
    indexed.sort(
      (a, b) =>
        a.intervention.atVirtualTimeMs - b.intervention.atVirtualTimeMs || a.index - b.index,
    );
    return new InterventionLog(indexed.map((entry) => entry.intervention));
  }

  get entries(): readonly Intervention[] {
    return this.sorted;
  }

  get size(): number {
    return this.sorted.length;
  }

  /** A new log with the entry added after those that are at the same time. */
  append(intervention: Intervention): InterventionLog {
    return InterventionLog.from([...this.sorted, intervention]);
  }

  /** The entries with `afterMs < time <= untilMs`, in the order they take effect. */
  between(afterMs: number, untilMs: number): readonly Intervention[] {
    return this.sorted.filter(
      (entry) => entry.atVirtualTimeMs > afterMs && entry.atVirtualTimeMs <= untilMs,
    );
  }

  /** The entries at or before `untilMs`. */
  upTo(untilMs: number): readonly Intervention[] {
    return this.sorted.filter((entry) => entry.atVirtualTimeMs <= untilMs);
  }
}

type CacheAction = Extract<Intervention["action"], { kind: "add-cache" }>;
type ArchitectureOf = Pick<SimulationInput, "nodes" | "edges" | "requestClasses">;

/** Kinds of node a cache can be put in front of, and kinds that can call it. */
const CACHEABLE_KINDS: readonly SimulationInput["nodes"][number]["kind"][] = [
  "application-server",
  "sql-database",
];
const CANNOT_CALL_A_CACHE: readonly SimulationInput["nodes"][number]["kind"][] = [
  "cache",
  "message-queue",
];

/**
 * The architecture with the cache of the action put in: a new cache node, a connection from the
 * caller to it, and a step for it in front of every step of the backend that the caller calls, in
 * every request class. This is cache-aside: the caller asks the cache first and goes to the
 * backend only for what the cache does not hold. The input comes back unchanged (the same
 * object) when there is no place to put it, which validation reports.
 */
function insertCache<TInput extends ArchitectureOf>(input: TInput, action: CacheAction): TInput {
  if (input.nodes.some((node) => node.id === action.nodeId)) {
    return input;
  }
  const graph = new GraphIndex(input);
  const route = graph.findRoute(action.afterNodeId, action.beforeNodeId);
  if (route === null) {
    return input;
  }
  const clients = input.nodes.filter((node) => node.kind === "traffic-generator");
  const requestClasses = input.requestClasses.map((requestClass) => {
    const tree = buildCallTree(
      requestClass.steps,
      graph,
      clients.map((client) => client.id),
    );
    const steps = requestClass.steps.flatMap((step, index) => {
      const parent = tree[index]?.parentIndex ?? null;
      const callerId = parent === null ? null : requestClass.steps[parent]?.nodeId;
      if (step.nodeId !== action.beforeNodeId || callerId !== action.afterNodeId) {
        return [step];
      }
      return [
        {
          nodeId: action.nodeId,
          cpuTimeMs: action.cpuTimeMs,
          diskIops: 0,
          connectionHoldTimeMs: 0,
        },
        step,
      ];
    });
    return steps.length === requestClass.steps.length ? requestClass : { ...requestClass, steps };
  });
  if (requestClasses.every((requestClass, index) => requestClass === input.requestClasses[index])) {
    return input;
  }
  return {
    ...input,
    nodes: [
      ...input.nodes,
      {
        id: action.nodeId,
        name: action.name,
        hostId: null,
        resourceLimits: {},
        kind: "cache" as const,
        keyspaceSize: action.keyspaceSize,
        zipfExponent: action.zipfExponent,
        itemSizeBytes: action.itemSizeBytes,
        memoryBytes: action.memoryBytes,
        ttlMs: action.ttlMs,
      },
    ],
    edges: [
      ...input.edges,
      {
        id: `add-cache:${action.nodeId}`,
        sourceNodeId: action.afterNodeId,
        targetNodeId: action.nodeId,
        // The caller reaches the cache as it reaches the backend, but never retries it or waits
        // longer for it than for a lookup: a slow cache is a miss, not a reason to fail.
        connection: {
          ...route.connection,
          timeoutMs: null,
          maxRetries: 0,
          retryBackoff: "none",
          retryBackoffBaseMs: 0,
          retryJitterRatio: 0,
          propagateDeadline: false,
        },
      },
    ],
    requestClasses,
  };
}

/** Checks that every entry of the log can be applied to this architecture. It never throws. */
export function validateInterventions(
  input: ArchitectureOf,
  log: InterventionLog,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();
  // The architecture as it is when each entry takes effect: caches added before it are in it.
  let current: ArchitectureOf = input;
  log.entries.forEach((entry, index) => {
    const path = ["interventions", index];
    if (seen.has(entry.id)) {
      issues.push({
        code: "DUPLICATE_INTERVENTION",
        message: `The intervention "${entry.id}" appears more than once.`,
        path,
        params: { id: entry.id },
      });
    }
    seen.add(entry.id);
    const action = entry.action;
    if (action.kind === "add-cache") {
      const problem = cacheProblem(current, action);
      if (problem !== null) {
        issues.push({
          code: problem.code,
          message: `The intervention "${entry.id}": ${problem.message}`,
          path,
          params: { id: entry.id, ...problem.params },
        });
        return;
      }
      current = insertCache(current, action);
      return;
    }
    const node = current.nodes.find((candidate) => candidate.id === action.nodeId);
    if (node === undefined) {
      issues.push({
        code: "UNKNOWN_INTERVENTION_NODE",
        message: `The intervention "${entry.id}" refers to the unknown node "${action.nodeId}".`,
        path,
        params: { id: entry.id, node: action.nodeId },
      });
      return;
    }
    if (
      action.kind === "scale-node-replicas" &&
      node.kind !== "application-server" &&
      node.kind !== "worker"
    ) {
      issues.push({
        code: "NODE_CANNOT_BE_SCALED",
        message: `The node "${node.id}" has no replicas to scale.`,
        path,
        params: { id: entry.id, node: node.id },
      });
    }
  });
  return issues;
}

/** Why a cache cannot be added to this architecture, or null when it can. */
function cacheProblem(
  input: ArchitectureOf,
  action: CacheAction,
): { code: string; message: string; params: Record<string, string> } | null {
  const node = (id: string) => input.nodes.find((candidate) => candidate.id === id);
  if (node(action.nodeId) !== undefined) {
    return {
      code: "CACHE_ALREADY_EXISTS",
      message: `the node "${action.nodeId}" already exists.`,
      params: { node: action.nodeId },
    };
  }
  const after = node(action.afterNodeId);
  const before = node(action.beforeNodeId);
  for (const [found, id] of [
    [after, action.afterNodeId],
    [before, action.beforeNodeId],
  ] as const) {
    if (found === undefined) {
      return {
        code: "UNKNOWN_INTERVENTION_NODE",
        message: `it refers to the unknown node "${id}".`,
        params: { node: id },
      };
    }
  }
  if (after === undefined || before === undefined) {
    return null;
  }
  if (!CACHEABLE_KINDS.includes(before.kind) || CANNOT_CALL_A_CACHE.includes(after.kind)) {
    return {
      code: "CACHE_NOT_SUPPORTED_HERE",
      message: `a cache cannot stand between "${after.id}" and "${before.id}".`,
      params: { after: after.id, before: before.id },
    };
  }
  if (insertCache(input, action) === input) {
    return {
      code: "CACHE_HAS_NO_INSERTION_POINT",
      message: `no request class calls "${before.id}" from "${after.id}", so there is no path to put the cache in.`,
      params: { after: after.id, before: before.id },
    };
  }
  return null;
}

/**
 * The architecture after the entries of the log up to `untilMs` that change it: scaling and the
 * caches added. Failures and recoveries are not part of the architecture, so they leave it as it
 * is. A cache added is a new node, so it starts empty.
 */
export function applyArchitectureChanges(
  input: SimulationInput,
  log: InterventionLog,
  untilMs: number,
): SimulationInput {
  const replicas = new Map<string, number>();
  let current = input;
  for (const entry of log.upTo(untilMs)) {
    if (entry.action.kind === "scale-node-replicas") {
      replicas.set(entry.action.nodeId, entry.action.replicas);
    } else if (entry.action.kind === "add-cache") {
      current = insertCache(current, entry.action);
    }
  }
  if (replicas.size === 0) {
    return current;
  }
  return {
    ...current,
    nodes: current.nodes.map((node) => {
      const scaled = replicas.get(node.id);
      return scaled !== undefined && (node.kind === "application-server" || node.kind === "worker")
        ? { ...node, replicas: scaled }
        : node;
    }),
  };
}
