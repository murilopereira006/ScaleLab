import type { Architecture, Edge, Node, ValidationIssue } from "@scalelab/domain";
import type { ComponentRegistry } from "../component-registry";
import { findDirectedCycle } from "./find-directed-cycle";

type IssueList = ValidationIssue[];

function findDuplicates(identifiers: readonly string[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const identifier of identifiers) {
    if (seen.has(identifier)) {
      duplicates.add(identifier);
    }
    seen.add(identifier);
  }
  return duplicates;
}

function validateUniqueIdentifiers(architecture: Architecture, issues: IssueList): void {
  const groups = [
    { collection: "nodes", label: "node", ids: architecture.nodes.map((node) => node.id) },
    { collection: "edges", label: "edge", ids: architecture.edges.map((edge) => edge.id) },
    {
      collection: "systems",
      label: "system",
      ids: architecture.systems.map((system) => system.id),
    },
  ] as const;

  for (const { collection, label, ids } of groups) {
    const duplicates = findDuplicates(ids);
    ids.forEach((id, index) => {
      if (duplicates.has(id)) {
        issues.push({
          code: "DUPLICATE_ID",
          message: `The ${label} identifier "${id}" is used more than once`,
          path: [collection, index, "id"],
          params: { kind: label, id },
        });
      }
    });
  }
}

function validateNode(
  node: Node,
  index: number,
  context: {
    registry: ComponentRegistry;
    nodesById: ReadonlyMap<string, Node>;
    systemIds: ReadonlySet<string>;
  },
  issues: IssueList,
): void {
  const definition = context.registry.get(node.componentType);
  if (definition === undefined) {
    issues.push({
      code: "UNKNOWN_COMPONENT_TYPE",
      message: `Node "${node.id}" uses the unknown component type "${node.componentType}"`,
      path: ["nodes", index, "componentType"],
      params: { node: node.id, type: node.componentType },
    });
  } else {
    const configResult = definition.configSchema.safeParse(node.config);
    if (!configResult.success) {
      for (const issue of configResult.error.issues) {
        issues.push({
          code: "INVALID_NODE_CONFIG",
          message: `Node "${node.id}": ${issue.message}`,
          params: { node: node.id, detail: issue.message },
          path: [
            "nodes",
            index,
            "config",
            ...issue.path.filter(
              (segment): segment is string | number => typeof segment !== "symbol",
            ),
          ],
        });
      }
    }
  }

  if (node.hostId !== undefined) {
    const host = context.nodesById.get(node.hostId);
    const hostDefinition =
      host === undefined ? undefined : context.registry.get(host.componentType);
    if (host === undefined) {
      issues.push({
        code: "UNKNOWN_HOST",
        message: `Node "${node.id}" is nested in the unknown host "${node.hostId}"`,
        path: ["nodes", index, "hostId"],
        params: { node: node.id, host: node.hostId },
      });
    } else if (host.id === node.id || hostDefinition?.category !== "infrastructure") {
      issues.push({
        code: "INVALID_HOST",
        message: `Node "${node.id}" can only be nested in an infrastructure node such as a physical server`,
        path: ["nodes", index, "hostId"],
        params: { node: node.id },
      });
    }
  }

  node.systemIds.forEach((systemId, systemIndex) => {
    if (!context.systemIds.has(systemId)) {
      issues.push({
        code: "UNKNOWN_SYSTEM",
        message: `Node "${node.id}" belongs to the unknown system "${systemId}"`,
        path: ["nodes", index, "systemIds", systemIndex],
        params: { node: node.id, system: systemId },
      });
    }
  });
}

function validateEdge(
  edge: Edge,
  index: number,
  context: { registry: ComponentRegistry; nodesById: ReadonlyMap<string, Node> },
  issues: IssueList,
): void {
  const source = context.nodesById.get(edge.sourceNodeId);
  const target = context.nodesById.get(edge.targetNodeId);
  if (source === undefined) {
    issues.push({
      code: "UNKNOWN_EDGE_NODE",
      message: `Edge "${edge.id}" starts at the unknown node "${edge.sourceNodeId}"`,
      path: ["edges", index, "sourceNodeId"],
      params: { edge: edge.id, node: edge.sourceNodeId, end: "start" },
    });
  }
  if (target === undefined) {
    issues.push({
      code: "UNKNOWN_EDGE_NODE",
      message: `Edge "${edge.id}" ends at the unknown node "${edge.targetNodeId}"`,
      path: ["edges", index, "targetNodeId"],
      params: { edge: edge.id, node: edge.targetNodeId, end: "end" },
    });
  }
  if (source === undefined || target === undefined) {
    return;
  }

  const sourcePort = context.registry
    .get(source.componentType)
    ?.ports.find((port) => port.id === edge.sourcePortId);
  const targetPort = context.registry
    .get(target.componentType)
    ?.ports.find((port) => port.id === edge.targetPortId);

  // Unknown component types are reported on the node, so the edge stays quiet about them.
  const isSourceTypeKnown = context.registry.has(source.componentType);
  const isTargetTypeKnown = context.registry.has(target.componentType);
  if (isSourceTypeKnown && sourcePort === undefined) {
    issues.push({
      code: "UNKNOWN_PORT",
      message: `Edge "${edge.id}" uses the unknown port "${edge.sourcePortId}" on "${source.id}"`,
      path: ["edges", index, "sourcePortId"],
      params: { edge: edge.id, port: edge.sourcePortId, node: source.id },
    });
  }
  if (isTargetTypeKnown && targetPort === undefined) {
    issues.push({
      code: "UNKNOWN_PORT",
      message: `Edge "${edge.id}" uses the unknown port "${edge.targetPortId}" on "${target.id}"`,
      path: ["edges", index, "targetPortId"],
      params: { edge: edge.id, port: edge.targetPortId, node: target.id },
    });
  }
  if (sourcePort === undefined || targetPort === undefined) {
    return;
  }

  if (sourcePort.direction !== "output" || targetPort.direction !== "input") {
    issues.push({
      code: "WRONG_PORT_DIRECTION",
      message: `Edge "${edge.id}" must connect an output port to an input port`,
      path: ["edges", index],
      params: { edge: edge.id },
    });
  }
  if (sourcePort.kind !== targetPort.kind) {
    issues.push({
      code: "INCOMPATIBLE_PORT_KINDS",
      message: `Edge "${edge.id}" connects a "${sourcePort.kind}" port to a "${targetPort.kind}" port`,
      path: ["edges", index],
      params: { edge: edge.id, sourceKind: sourcePort.kind, targetKind: targetPort.kind },
    });
  }
}

function validateAcyclic(architecture: Architecture, issues: IssueList): void {
  const cycle = findDirectedCycle(
    architecture.edges.map((edge) => [edge.sourceNodeId, edge.targetNodeId] as const),
  );
  if (cycle !== undefined) {
    issues.push({
      code: "CYCLE_DETECTED",
      message: `The architecture contains a dependency cycle: ${cycle.join(" -> ")}`,
      path: ["edges"],
      params: { cycle: cycle.join(" → ") },
    });
  }
}

/**
 * Checks the structure of an architecture against the components registered in the editor.
 * It never throws: every problem found is returned so the UI can list them all at once.
 */
export function validateArchitectureGraph(
  architecture: Architecture,
  registry: ComponentRegistry,
): readonly ValidationIssue[] {
  const issues: IssueList = [];
  const nodesById = new Map(architecture.nodes.map((node) => [node.id, node] as const));
  const systemIds = new Set<string>(architecture.systems.map((system) => system.id));

  validateUniqueIdentifiers(architecture, issues);
  architecture.nodes.forEach((node, index) => {
    validateNode(node, index, { registry, nodesById, systemIds }, issues);
  });
  architecture.edges.forEach((edge, index) => {
    validateEdge(edge, index, { registry, nodesById }, issues);
  });
  validateAcyclic(architecture, issues);

  return issues;
}
