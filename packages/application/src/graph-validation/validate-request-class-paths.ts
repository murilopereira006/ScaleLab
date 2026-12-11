import type { Architecture, RequestClass, ValidationIssue } from "@scalelab/domain";
import type { ComponentRegistry } from "../component-registry";

type IssueList = ValidationIssue[];

/**
 * Nodes of the "networking" category (such as a load balancer) are transparent: a request
 * crosses them without them appearing as a step in its path.
 */
const TRANSPARENT_CATEGORY = "networking";
const ENTRY_CATEGORY = "traffic";

class PathGraph {
  private readonly successorsByNode = new Map<string, string[]>();

  constructor(
    architecture: Architecture,
    private readonly registry: ComponentRegistry,
  ) {
    for (const edge of architecture.edges) {
      const successors = this.successorsByNode.get(edge.sourceNodeId) ?? [];
      successors.push(edge.targetNodeId);
      this.successorsByNode.set(edge.sourceNodeId, successors);
    }
    this.nodeCategories = new Map(
      architecture.nodes.map((node) => [node.id, this.registry.get(node.componentType)?.category]),
    );
  }

  private readonly nodeCategories: ReadonlyMap<string, string | undefined>;

  hasNode(nodeId: string): boolean {
    return this.nodeCategories.has(nodeId);
  }

  categoryOf(nodeId: string): string | undefined {
    return this.nodeCategories.get(nodeId);
  }

  /** True when `to` follows `from` through edges that only cross transparent nodes. */
  isReachable(from: string, to: string): boolean {
    const visited = new Set<string>();
    const pending = [from];
    while (pending.length > 0) {
      const current = pending.pop();
      if (current === undefined) {
        break;
      }
      for (const successor of this.successorsByNode.get(current) ?? []) {
        if (successor === to) {
          return true;
        }
        const isTransparent = this.categoryOf(successor) === TRANSPARENT_CATEGORY;
        if (isTransparent && !visited.has(successor)) {
          visited.add(successor);
          pending.push(successor);
        }
      }
    }
    return false;
  }

  entryNodeIds(): readonly string[] {
    return [...this.nodeCategories]
      .filter(([, category]) => category === ENTRY_CATEGORY)
      .map(([nodeId]) => nodeId);
  }
}

function validateRequestClass(
  requestClass: RequestClass,
  classIndex: number,
  graph: PathGraph,
  issues: IssueList,
): void {
  const basePath = ["requestClasses", classIndex] as const;

  requestClass.steps.forEach((step, stepIndex) => {
    if (!graph.hasNode(step.nodeId)) {
      issues.push({
        code: "UNKNOWN_STEP_NODE",
        message: `Request class "${requestClass.id}" step ${stepIndex + 1} targets the unknown node "${step.nodeId}"`,
        path: [...basePath, "steps", stepIndex, "nodeId"],
        params: { class: requestClass.name, step: stepIndex + 1, node: step.nodeId },
      });
    }
  });
  if (requestClass.steps.some((step) => !graph.hasNode(step.nodeId))) {
    return;
  }

  const [firstStep] = requestClass.steps;
  if (firstStep !== undefined) {
    const isReachableFromEntry = graph
      .entryNodeIds()
      .some((entryNodeId) => graph.isReachable(entryNodeId, firstStep.nodeId));
    if (!isReachableFromEntry) {
      issues.push({
        code: "ENTRY_NOT_REACHABLE",
        message: `Request class "${requestClass.id}" starts at "${firstStep.nodeId}", which no traffic generator reaches`,
        path: [...basePath, "steps", 0, "nodeId"],
        params: { class: requestClass.name, node: firstStep.nodeId },
      });
    }
  }

  requestClass.steps.forEach((step, stepIndex) => {
    if (stepIndex === 0) {
      return;
    }
    const earlierSteps = requestClass.steps.slice(0, stepIndex);
    // Any earlier step may be the caller: with cache-aside the application server calls the
    // cache and then, on a miss, the database, so the database is not linked to the cache.
    const isCalledByEarlierStep = earlierSteps.some((earlierStep) =>
      graph.isReachable(earlierStep.nodeId, step.nodeId),
    );
    if (!isCalledByEarlierStep) {
      issues.push({
        code: "PATH_NOT_CONNECTED",
        message: `Request class "${requestClass.id}" reaches "${step.nodeId}" at step ${stepIndex + 1}, but no earlier step is connected to it`,
        path: [...basePath, "steps", stepIndex, "nodeId"],
        params: { class: requestClass.name, node: step.nodeId, step: stepIndex + 1 },
      });
    }
  });
}

/**
 * Checks that every request class describes a path the architecture can actually carry:
 * known nodes, an entry reachable from a traffic generator, and a connection between each
 * pair of consecutive steps. It never throws; every problem is returned.
 */
export function validateRequestClassPaths(
  architecture: Architecture,
  requestClasses: readonly RequestClass[],
  registry: ComponentRegistry,
): readonly ValidationIssue[] {
  const issues: IssueList = [];
  const graph = new PathGraph(architecture, registry);

  const seenClassIds = new Set<string>();
  requestClasses.forEach((requestClass, index) => {
    if (seenClassIds.has(requestClass.id)) {
      issues.push({
        code: "DUPLICATE_ID",
        message: `The request class identifier "${requestClass.id}" is used more than once`,
        path: ["requestClasses", index, "id"],
        params: { kind: "request-class", id: requestClass.id },
      });
    }
    seenClassIds.add(requestClass.id);
    validateRequestClass(requestClass, index, graph, issues);
  });

  return issues;
}
