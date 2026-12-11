import {
  createValidationErrorFromZod,
  ValidationError,
  type ValidationIssue,
} from "@scalelab/domain";
import {
  SIMULATION_NODE_KINDS,
  simulationInputSchema,
  simulationNodeSchema,
  validateSimulationInput,
  type SimulationInput,
  type SimulationNode,
} from "@scalelab/simulation-core";
import type { ProjectDraft } from "../project-draft";

function isSimulationNodeKind(componentType: string): boolean {
  return SIMULATION_NODE_KINDS.some((kind) => kind === componentType);
}

/**
 * The health check of a load balancer, from its settings: the times when it is turned on, and
 * none when it is off. Other components have none.
 */
function readHealthCheck(node: {
  componentType: string;
  config: Readonly<Record<string, unknown>>;
}) {
  if (node.componentType !== "load-balancer") {
    return {};
  }
  const { healthCheckEnabled, healthCheckDetectionMs, healthCheckRecoveryMs } = node.config;
  return {
    healthCheck:
      healthCheckEnabled === true
        ? { detectionMs: healthCheckDetectionMs, recoveryMs: healthCheckRecoveryMs }
        : null,
  };
}

function mapNodes(draft: ProjectDraft, issues: ValidationIssue[]): SimulationNode[] {
  const nodes: SimulationNode[] = [];
  draft.architecture.nodes.forEach((node, index) => {
    if (!isSimulationNodeKind(node.componentType)) {
      issues.push({
        code: "UNSUPPORTED_COMPONENT",
        message: `The component type "${node.componentType}" has no simulation model.`,
        path: ["nodes", index, "componentType"],
        params: { node: node.id, type: node.componentType },
      });
      return;
    }
    const parsed = simulationNodeSchema.safeParse({
      ...node.config,
      ...readHealthCheck(node),
      kind: node.componentType,
      id: node.id,
      name: node.name,
      hostId: node.hostId ?? null,
      resourceLimits: node.resourceLimits ?? {},
    });
    if (parsed.success) {
      nodes.push(parsed.data);
      return;
    }
    for (const issue of createValidationErrorFromZod("Invalid node", parsed.error).issues) {
      issues.push({
        ...issue,
        path: ["nodes", index, "config", ...issue.path],
        params: { node: node.id, detail: issue.message },
      });
    }
  });
  return nodes;
}

/**
 * Converts the project being edited into the input every engine takes: a plain, validated
 * description of components, connections, request classes and workload.
 *
 * @throws ValidationError listing every problem when the project cannot be simulated.
 */
export function mapGraphToSimulationInput(draft: ProjectDraft): SimulationInput {
  const issues: ValidationIssue[] = [];
  const nodes = mapNodes(draft, issues);

  if (draft.workload === null) {
    issues.push({
      code: "NO_WORKLOAD",
      message: "Create a workload to describe the traffic that reaches the architecture.",
      path: ["workload"],
    });
  }
  if (issues.length > 0 || draft.workload === null) {
    throw new ValidationError("The project cannot be simulated", issues);
  }

  const parsed = simulationInputSchema.safeParse({
    nodes,
    edges: draft.architecture.edges.map((edge) => ({
      id: edge.id,
      sourceNodeId: edge.sourceNodeId,
      targetNodeId: edge.targetNodeId,
      connection: edge.connection,
    })),
    requestClasses: draft.requestClasses,
    workload: draft.workload,
    seed: draft.seed,
  });
  if (!parsed.success) {
    throw createValidationErrorFromZod("The project cannot be simulated", parsed.error);
  }

  const referenceIssues = validateSimulationInput(parsed.data);
  if (referenceIssues.length > 0) {
    throw new ValidationError("The project cannot be simulated", referenceIssues);
  }
  return parsed.data;
}
