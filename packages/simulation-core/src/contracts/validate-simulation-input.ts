import type { ValidationIssue } from "@scalelab/domain";
import type { SimulationInput } from "./simulation-input";

/**
 * Checks that the references inside a simulation input hold together. The shape of each part is
 * already guaranteed by `simulationInputSchema`; this covers what a schema cannot see.
 * It never throws: every problem found is returned.
 */
export function validateSimulationInput(input: SimulationInput): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const nodesById = new Map(input.nodes.map((node) => [node.id, node] as const));

  const seen = new Set<string>();
  input.nodes.forEach((node, index) => {
    if (seen.has(node.id)) {
      issues.push({
        code: "DUPLICATE_NODE",
        message: `The node identifier "${node.id}" is used more than once.`,
        path: ["nodes", index, "id"],
        params: { id: node.id },
      });
    }
    seen.add(node.id);

    if (node.hostId !== null && nodesById.get(node.hostId)?.kind !== "physical-server") {
      issues.push({
        code: "INVALID_HOST",
        message: `Node "${node.id}" is nested in "${node.hostId}", which is not a physical server.`,
        path: ["nodes", index, "hostId"],
        params: { node: node.id, host: node.hostId },
      });
    }
  });

  input.edges.forEach((edge, index) => {
    for (const [field, nodeId] of [
      ["sourceNodeId", edge.sourceNodeId],
      ["targetNodeId", edge.targetNodeId],
    ] as const) {
      if (!nodesById.has(nodeId)) {
        issues.push({
          code: "UNKNOWN_EDGE_NODE",
          message: `Edge "${edge.id}" refers to the unknown node "${nodeId}".`,
          path: ["edges", index, field],
          params: { edge: edge.id, node: nodeId },
        });
      }
    }
  });

  input.edges.forEach((edge, index) => {
    const weights = edge.connection.replicaWeights ?? [];
    if (weights.length > 0 && nodesById.get(edge.sourceNodeId)?.kind !== "load-balancer") {
      issues.push({
        code: "REPLICA_WEIGHTS_WITHOUT_BALANCER",
        message: `Edge "${edge.id}" has replica weights but does not leave a load balancer.`,
        path: ["edges", index, "connection", "replicaWeights"],
        params: { edge: edge.id },
      });
    }
  });

  input.requestClasses.forEach((requestClass, classIndex) => {
    requestClass.steps.forEach((step, stepIndex) => {
      if (!nodesById.has(step.nodeId)) {
        issues.push({
          code: "UNKNOWN_STEP_NODE",
          message: `Request class "${requestClass.name}" step ${stepIndex + 1} refers to the unknown node "${step.nodeId}".`,
          path: ["requestClasses", classIndex, "steps", stepIndex, "nodeId"],
          params: { class: requestClass.name, step: stepIndex + 1, node: step.nodeId },
        });
      }
    });
  });

  if (input.warmupMs !== undefined && input.warmupMs >= input.workload.durationMs) {
    issues.push({
      code: "WARMUP_TOO_LONG",
      message: "The warm-up must end before the workload does.",
      path: ["warmupMs"],
      params: { warmupMs: input.warmupMs, durationMs: input.workload.durationMs },
    });
  }

  const classIds = new Set<string>(input.requestClasses.map((requestClass) => requestClass.id));
  input.workload.classMix.forEach((share, index) => {
    if (!classIds.has(share.requestClassId)) {
      issues.push({
        code: "UNKNOWN_REQUEST_CLASS_IN_MIX",
        message: `The workload mixes the unknown request class "${share.requestClassId}".`,
        path: ["workload", "classMix", index, "requestClassId"],
        params: { id: share.requestClassId },
      });
    }
  });

  return issues;
}
