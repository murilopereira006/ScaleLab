import type { GraphPatch, GraphPatchOperation, ProjectDraft } from "@scalelab/application";
import type { Diagnosis, Evidence, Severity } from "../diagnosis/diagnosis";

/** The utilization a change aims for, so that the component has room for a rise in load. */
export const TARGET_UTILIZATION = 0.6;
/** The utilization a component that is too big is cut down to. */
export const RIGHT_SIZED_UTILIZATION = 0.5;
/** How much more a pool of connections is given. */
export const POOL_GROWTH = 1.5;
/** The wait before the first retry, and the jitter, that a connection is given when it has none. */
export const MIN_BACKOFF_BASE_MS = 100;
export const BACKOFF_JITTER_RATIO = 0.3;

export const RECOMMENDATION_ACTIONS = [
  "add-replicas",
  "add-cache",
  "grow-connection-pool",
  "add-workers",
  "add-retry-backoff",
  "add-redundancy",
  "remove-replicas",
] as const;
export type RecommendationAction = (typeof RECOMMENDATION_ACTIONS)[number];

/** Why each kind of recommendation is risky, as the codes the interface has a text for. */
export const RISK_REASONS = [
  "adds-cost",
  "cache-can-serve-stale-data",
  "database-may-be-limited-by-cpu",
  "slower-recovery-of-single-failures",
  "less-room-for-spikes",
] as const;

export type Risk = "low" | "medium" | "high";

/**
 * A change the advisor proposes, why, and what it risks. The text is made from the codes by the
 * interface; the patch is what applying it does to the project.
 */
export interface Recommendation {
  readonly id: string;
  /** The rule and the cause of the diagnosis it answers. */
  readonly rule: string;
  readonly cause: string;
  readonly severity: Severity;
  readonly nodeId: string;
  readonly action: RecommendationAction;
  /** Figures for the text of the recommendation (new counts, sizes). */
  readonly parameters: Readonly<Record<string, number>>;
  readonly risk: Risk;
  /** Why it is risky, as a code. */
  readonly riskReason: string;
  readonly evidence: readonly Evidence[];
  /** Cores the change adds (negative when it takes some away): the cost it brings. */
  readonly addedCores: number;
  readonly patch: GraphPatch;
}

export interface RecommendOptions {
  /** The settings a new component of this type starts with. */
  readonly defaultConfigOf: (
    componentType: string,
  ) => Readonly<Record<string, unknown>> | undefined;
}

const numberOf = (config: Readonly<Record<string, unknown>>, key: string): number | undefined => {
  const value = config[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
};

const evidenceOf = (diagnosis: Diagnosis, metric: string): number | undefined =>
  diagnosis.evidence.find((entry) => entry.metric === metric)?.value;

function freeId(draft: ProjectDraft, base: string): string {
  const taken = new Set<string>(draft.architecture.nodes.map((node) => node.id));
  for (let n = 1; ; n += 1) {
    const candidate = `${base}-${String(n)}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}

/** Steps of the classes where `callerId` calls `backendId`: where a cache goes, one for each class. */
function insertionsBefore(draft: ProjectDraft, callerId: string, backendId: string) {
  return draft.requestClasses.flatMap((requestClass) => {
    const index = requestClass.steps.findIndex((step) => step.nodeId === backendId);
    const called =
      index > 0 && requestClass.steps.slice(0, index).some((step) => step.nodeId === callerId);
    return called ? [{ requestClassId: requestClass.id, atIndex: index }] : [];
  });
}

/**
 * The changes that answer the diagnoses, one for each that has a change to make, in the order of
 * the diagnoses. They are rules, not guesses: the same project and the same diagnoses always
 * give the same recommendations.
 */
export function recommend(
  draft: ProjectDraft,
  diagnoses: readonly Diagnosis[],
  options: RecommendOptions,
): readonly Recommendation[] {
  const recommendations: Recommendation[] = [];
  for (const diagnosis of diagnoses) {
    const node = draft.architecture.nodes.find((entry) => entry.id === diagnosis.nodeId);
    if (node === undefined) {
      continue;
    }
    const base = {
      id: `${diagnosis.rule}:${diagnosis.nodeId}`,
      rule: diagnosis.rule,
      cause: diagnosis.cause,
      severity: diagnosis.severity,
      nodeId: diagnosis.nodeId,
      evidence: diagnosis.evidence,
    };
    const patchOf = (label: string, operations: readonly GraphPatchOperation[]): GraphPatch => ({
      id: base.id,
      label,
      operations,
    });
    const replicas = numberOf(node.config, "replicas");
    const coresPerReplica = numberOf(node.config, "coresPerReplica") ?? 1;

    switch (diagnosis.cause) {
      case "cpu-near-limit": {
        const utilization = evidenceOf(diagnosis, "cpu-utilization");
        if (replicas === undefined || utilization === undefined) {
          break;
        }
        const wanted = Math.max(
          replicas + 1,
          Math.ceil((replicas * utilization) / TARGET_UTILIZATION),
        );
        recommendations.push({
          ...base,
          action: "add-replicas",
          parameters: { from: replicas, to: wanted },
          risk: "low",
          riskReason: "adds-cost",
          addedCores: (wanted - replicas) * coresPerReplica,
          patch: patchOf("Add replicas", [
            { op: "update-node-config", nodeId: node.id, config: { replicas: wanted } },
          ]),
        });
        break;
      }
      case "reads-overload-the-database": {
        const defaults = options.defaultConfigOf("cache");
        const callers = draft.architecture.edges.filter((edge) => edge.targetNodeId === node.id);
        const caller = callers
          .map((edge) => draft.architecture.nodes.find((entry) => entry.id === edge.sourceNodeId))
          .find((entry) => entry?.componentType === "application-server");
        if (defaults === undefined || caller === undefined) {
          break;
        }
        const steps = insertionsBefore(draft, caller.id, node.id);
        if (steps.length === 0) {
          break;
        }
        const cacheId = freeId(draft, "advisor-cache");
        recommendations.push({
          ...base,
          action: "add-cache",
          parameters: { classes: steps.length },
          risk: "medium",
          riskReason: "cache-can-serve-stale-data",
          addedCores: 1,
          patch: patchOf("Add a cache", [
            {
              op: "add-node",
              nodeId: cacheId,
              componentType: "cache",
              name: "Cache",
              config: defaults,
              placeNear: node.id,
            },
            {
              op: "add-edge",
              sourceNodeId: caller.id,
              sourcePortId: "cache-lookups",
              targetNodeId: cacheId,
              targetPortId: "lookups",
              portKind: "cache",
            },
            // From the last class to the first, so that an insertion does not move another.
            ...steps.map((step): GraphPatchOperation => ({
              op: "insert-request-step",
              requestClassId: step.requestClassId,
              atIndex: step.atIndex,
              step: { nodeId: cacheId, cpuTimeMs: 0.1 },
            })),
          ]),
        });
        break;
      }
      case "connection-pool-exhausted": {
        const connections = numberOf(node.config, "maxConnections");
        if (connections === undefined) {
          break;
        }
        const wanted = Math.ceil(connections * POOL_GROWTH);
        recommendations.push({
          ...base,
          action: "grow-connection-pool",
          parameters: { from: connections, to: wanted },
          risk: "medium",
          riskReason: "database-may-be-limited-by-cpu",
          addedCores: 0,
          patch: patchOf("Grow the connection pool", [
            { op: "update-node-config", nodeId: node.id, config: { maxConnections: wanted } },
          ]),
        });
        break;
      }
      case "workers-cannot-keep-up": {
        const published = evidenceOf(diagnosis, "published-rate");
        const capacity = evidenceOf(diagnosis, "worker-capacity");
        if (
          replicas === undefined ||
          published === undefined ||
          capacity === undefined ||
          capacity <= 0
        ) {
          break;
        }
        const wanted = Math.max(
          replicas + 1,
          Math.ceil((replicas * published) / (capacity * TARGET_UTILIZATION)),
        );
        recommendations.push({
          ...base,
          action: "add-workers",
          parameters: { from: replicas, to: wanted },
          risk: "low",
          riskReason: "adds-cost",
          addedCores: (wanted - replicas) * coresPerReplica,
          patch: patchOf("Add workers", [
            { op: "update-node-config", nodeId: node.id, config: { replicas: wanted } },
          ]),
        });
        break;
      }
      case "retries-amplify-overload": {
        const edge = draft.architecture.edges.find((entry) => entry.id === diagnosis.edgeId);
        if (edge === undefined) {
          break;
        }
        recommendations.push({
          ...base,
          action: "add-retry-backoff",
          parameters: {
            baseMs: Math.max(edge.connection.retryBackoffBaseMs, MIN_BACKOFF_BASE_MS),
            jitter: BACKOFF_JITTER_RATIO,
          },
          risk: "low",
          riskReason: "slower-recovery-of-single-failures",
          addedCores: 0,
          patch: patchOf("Add backoff to retries", [
            {
              op: "update-edge-connection",
              edgeId: edge.id,
              connection: {
                retryBackoff: "exponential",
                retryBackoffBaseMs: Math.max(
                  edge.connection.retryBackoffBaseMs,
                  MIN_BACKOFF_BASE_MS,
                ),
                retryJitterRatio: BACKOFF_JITTER_RATIO,
              },
            },
          ]),
        });
        break;
      }
      case "failure-has-no-redundancy": {
        if (replicas === undefined || replicas >= 2) {
          break;
        }
        recommendations.push({
          ...base,
          action: "add-redundancy",
          parameters: { from: replicas, to: 2 },
          risk: "low",
          riskReason: "adds-cost",
          addedCores: (2 - replicas) * coresPerReplica,
          patch: patchOf("Add a second replica", [
            { op: "update-node-config", nodeId: node.id, config: { replicas: 2 } },
          ]),
        });
        break;
      }
      case "paying-for-idle-capacity": {
        const utilization = evidenceOf(diagnosis, "utilization");
        if (replicas === undefined || utilization === undefined) {
          break;
        }
        const wanted = Math.max(1, Math.ceil((replicas * utilization) / RIGHT_SIZED_UTILIZATION));
        if (wanted >= replicas) {
          break;
        }
        recommendations.push({
          ...base,
          action: "remove-replicas",
          parameters: { from: replicas, to: wanted },
          risk: "medium",
          riskReason: "less-room-for-spikes",
          addedCores: (wanted - replicas) * coresPerReplica,
          patch: patchOf("Remove idle replicas", [
            { op: "update-node-config", nodeId: node.id, config: { replicas: wanted } },
          ]),
        });
        break;
      }
    }
  }
  return recommendations;
}
