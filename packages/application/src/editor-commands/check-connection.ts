import type { Architecture, PortKind } from "@scalelab/domain";
import type { ComponentRegistry } from "../component-registry";
import { findDirectedCycle } from "../graph-validation/find-directed-cycle";

export interface ConnectionCandidate {
  readonly sourceNodeId: string;
  readonly sourcePortId: string;
  readonly targetNodeId: string;
  readonly targetPortId: string;
}

export type ConnectionCheck =
  | { readonly isValid: true; readonly portKind: PortKind }
  | {
      readonly isValid: false;
      readonly code: string;
      /** English text, kept as a fallback. Interfaces translate `code` with `params`. */
      readonly message: string;
      readonly params: Readonly<Record<string, string | number>>;
    };

function reject(
  code: string,
  message: string,
  params: Readonly<Record<string, string | number>> = {},
): ConnectionCheck {
  return { isValid: false, code, message, params };
}

/**
 * Decides whether a new connection can be drawn, with a message the user can act on.
 * The rules mirror `validateArchitectureGraph`, applied to one candidate edge.
 */
export function checkConnection(
  architecture: Architecture,
  registry: ComponentRegistry,
  candidate: ConnectionCandidate,
): ConnectionCheck {
  const source = architecture.nodes.find((node) => node.id === candidate.sourceNodeId);
  const target = architecture.nodes.find((node) => node.id === candidate.targetNodeId);
  if (source === undefined || target === undefined) {
    return reject("UNKNOWN_NODE", "One of the nodes you are connecting no longer exists.");
  }
  if (source.id === target.id) {
    return reject(
      "SELF_CONNECTION",
      `"${source.name}" cannot be connected to itself. Connect it to a different component.`,
      { node: source.name },
    );
  }

  const sourcePort = registry
    .get(source.componentType)
    ?.ports.find((port) => port.id === candidate.sourcePortId);
  const targetPort = registry
    .get(target.componentType)
    ?.ports.find((port) => port.id === candidate.targetPortId);
  if (sourcePort === undefined || targetPort === undefined) {
    return reject("UNKNOWN_PORT", "Start the connection from a port of a registered component.");
  }

  if (sourcePort.direction !== "output" || targetPort.direction !== "input") {
    return reject(
      "WRONG_PORT_DIRECTION",
      "Connections go from an output port to an input port. Start from an output and end at an input.",
    );
  }
  if (sourcePort.kind !== targetPort.kind) {
    return reject(
      "INCOMPATIBLE_PORT_KINDS",
      `"${sourcePort.name}" on "${source.name}" sends ${sourcePort.kind} traffic, but "${targetPort.name}" on "${target.name}" receives ${targetPort.kind} traffic. Connect ports of the same kind.`,
      {
        sourcePortId: sourcePort.id,
        sourcePortName: sourcePort.name,
        sourceNode: source.name,
        sourceKind: sourcePort.kind,
        targetPortId: targetPort.id,
        targetPortName: targetPort.name,
        targetNode: target.name,
        targetKind: targetPort.kind,
      },
    );
  }

  const isDuplicate = architecture.edges.some(
    (edge) =>
      edge.sourceNodeId === candidate.sourceNodeId &&
      edge.sourcePortId === candidate.sourcePortId &&
      edge.targetNodeId === candidate.targetNodeId &&
      edge.targetPortId === candidate.targetPortId,
  );
  if (isDuplicate) {
    return reject("DUPLICATE_CONNECTION", "These two ports are already connected.");
  }

  const cycle = findDirectedCycle([
    ...architecture.edges.map((edge) => [edge.sourceNodeId, edge.targetNodeId] as const),
    [candidate.sourceNodeId, candidate.targetNodeId] as const,
  ]);
  if (cycle !== undefined) {
    return reject(
      "WOULD_CREATE_CYCLE",
      `This connection would create a dependency cycle (${cycle.join(" → ")}). Remove a connection in the loop first.`,
      { cycle: cycle.join(" → ") },
    );
  }
  return { isValid: true, portKind: sourcePort.kind };
}
