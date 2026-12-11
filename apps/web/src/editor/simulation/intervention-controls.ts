import type { Intervention, SimulationInput } from "@scalelab/simulation-core";
import type { AcceptedIntervention } from "../../simulation";

/** A node the controls can act on. */
export interface ControlNode {
  readonly id: string;
  readonly name: string;
  readonly kind: SimulationInput["nodes"][number]["kind"];
  /** Replicas now, for the nodes that have them. */
  readonly replicas: number | null;
}

/** Kinds of node that have replicas the run can scale (the limit the engines document). */
export const SCALABLE_KINDS: readonly ControlNode["kind"][] = ["application-server", "worker"];

export function controlNodesOf(input: SimulationInput): readonly ControlNode[] {
  return input.nodes.map((node) => ({
    id: node.id,
    name: node.name,
    kind: node.kind,
    replicas: "replicas" in node ? node.replicas : null,
  }));
}

/** Nodes that can be taken down: everything that carries load, so not the traffic generator. */
export function failableNodes(nodes: readonly ControlNode[]): readonly ControlNode[] {
  return nodes.filter((node) => node.kind !== "traffic-generator");
}

export function scalableNodes(nodes: readonly ControlNode[]): readonly ControlNode[] {
  return nodes.filter((node) => SCALABLE_KINDS.includes(node.kind));
}

/** Ids of the nodes that are down, from the interventions the run accepted, in order. */
export function downNodeIds(accepted: readonly AcceptedIntervention[]): readonly string[] {
  const down = new Set<string>();
  for (const entry of accepted) {
    const action = entry.intervention?.action;
    if (action?.kind === "fail-node") {
      down.add(action.nodeId);
    } else if (action?.kind === "recover-node") {
      down.delete(action.nodeId);
    }
  }
  return [...down];
}

export type LiveAction =
  | { readonly kind: "fail-node"; readonly nodeId: string }
  | { readonly kind: "recover-node"; readonly nodeId: string }
  | { readonly kind: "scale-node-replicas"; readonly nodeId: string; readonly replicas: number };

/** The intervention to send, stamped with the virtual time the run is at. */
export function buildIntervention(
  id: string,
  atVirtualTimeMs: number,
  action: LiveAction,
): Intervention {
  return { id, atVirtualTimeMs, action } as unknown as Intervention;
}
