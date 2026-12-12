import type { AnalyticalResult } from "@scalelab/analytical-engine";
import type { DiagnosisContext } from "@scalelab/advisor";
import type { ProjectDraft } from "@scalelab/application";
import type { SimulationInput } from "@scalelab/simulation-core";

/** What a component costs for the period, by component. */
export interface CostByComponent {
  readonly componentId: string;
  readonly amount: number;
}

/** Deadline for a wait that is infinite: a number a rule can compare. */
const UNBOUNDED_WAIT_MS = 1e9;

/**
 * What the advisor is told about the project: the architecture as the simulation sees it and how
 * it behaves under its load, from the analytical estimate (the same figures the preview shows),
 * plus the scenario's failures and, when a price list is chosen, what each component costs.
 */
export function buildDiagnosisContext(
  draft: ProjectDraft,
  input: SimulationInput,
  analysis: AnalyticalResult,
  costs: { readonly total: number; readonly byComponent: readonly CostByComponent[] } | null,
): DiagnosisContext {
  return {
    nodes: input.nodes.map((node) => {
      const metrics = analysis.nodes.find((entry) => entry.nodeId === node.id);
      const resources = (metrics?.resources ?? []).map((usage) => ({
        resource: usage.resource,
        utilization: usage.utilization,
      }));
      const worst = metrics?.resources.find((usage) => usage.resource === metrics.worstResource);
      return {
        id: node.id,
        name: node.name,
        kind: node.kind,
        replicas: "replicas" in node ? node.replicas : null,
        hostId: node.hostId,
        arrivalRatePerSecond: metrics?.arrivalRatePerSecond ?? 0,
        utilization: worst?.utilization ?? 0,
        resources,
        rejectionRatio: metrics?.rejectionProbability ?? 0,
        cost: costs?.byComponent.find((entry) => entry.componentId === node.id)?.amount ?? null,
      };
    }),
    databases: analysis.databases.map((database) => {
      const total = database.byQueryType.reduce((sum, load) => sum + load.ratePerSecond, 0);
      const reads = database.byQueryType
        .filter((load) => load.queryType === "point-read" || load.queryType === "range-read")
        .reduce((sum, load) => sum + load.ratePerSecond, 0);
      return {
        nodeId: database.nodeId,
        readShare: total === 0 ? 0 : reads / total,
        connectionWaitMs: Number.isFinite(database.connectionWaitMs)
          ? database.connectionWaitMs
          : UNBOUNDED_WAIT_MS,
      };
    }),
    asyncPaths: analysis.asyncPaths.flatMap((path) =>
      path.workerNodeId === null
        ? []
        : [
            {
              queueNodeId: path.queueNodeId,
              workerNodeId: path.workerNodeId,
              stable: path.utilization < 1,
              publishedPerSecond: path.publishRatePerSecond,
              capacityPerSecond: Number.isFinite(path.consumerCapacityPerSecond)
                ? path.consumerCapacityPerSecond
                : 0,
            },
          ],
    ),
    edges: draft.architecture.edges.map((edge) => ({
      id: edge.id,
      from: edge.sourceNodeId,
      to: edge.targetNodeId,
      maxRetries: edge.connection.maxRetries,
      retryBackoff: edge.connection.retryBackoff,
      retryJitterRatio: edge.connection.retryJitterRatio,
    })),
    failedNodeIds: draft.interventions.flatMap((intervention) =>
      intervention.action.kind === "fail-node" ? [intervention.action.nodeId] : [],
    ),
    totalCost: costs?.total ?? null,
  };
}
