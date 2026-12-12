import type { Architecture } from "@scalelab/domain";

/** The component type of the traffic generator: who or what calls the system from outside. */
const CLIENT_TYPE = "traffic-generator";

/** Id of the group that holds the components no system claims. */
export const UNASSIGNED_ID = "unassigned";

export type C4ElementKind = "person" | "system" | "unassigned";

export interface C4Element {
  readonly id: string;
  readonly kind: C4ElementKind;
  readonly name: string;
  /** Components in the element (a person is one client component). */
  readonly componentCount: number;
}

export interface C4Relationship {
  readonly sourceId: string;
  readonly targetId: string;
  /** Connections between components that the relationship stands for. */
  readonly connectionCount: number;
}

/** The context level of C4: who uses which system, and which system depends on which. */
export interface C4ContextModel {
  readonly elements: readonly C4Element[];
  readonly relationships: readonly C4Relationship[];
}

/** The groups of a component: its systems, or the group of unassigned components. */
function groupsOf(systemIds: readonly string[], knownSystems: ReadonlySet<string>): string[] {
  const known = systemIds.filter((id) => knownSystems.has(id));
  return known.length === 0 ? [UNASSIGNED_ID] : known;
}

/**
 * The context view, derived only from the tags and the connections: every logical system is a
 * box, every client a person, and the components no system claims form one dashed box so that
 * nothing drawn in the editor goes missing. Connections inside a system disappear into it; those
 * between two systems become one relationship. A component in several systems counts in each.
 * The physical hierarchy plays no part: the same host may serve several systems.
 */
export function buildContextModel(architecture: Architecture): C4ContextModel {
  const knownSystems = new Set(architecture.systems.map((system) => system.id as string));
  const clients = architecture.nodes.filter((node) => node.componentType === CLIENT_TYPE);
  const clientIds = new Set(clients.map((node) => node.id as string));
  const others = architecture.nodes.filter((node) => !clientIds.has(node.id));

  const groupsByNode = new Map<string, readonly string[]>();
  for (const node of others) {
    groupsByNode.set(node.id, groupsOf(node.systemIds, knownSystems));
  }
  const memberCount = new Map<string, number>();
  for (const groups of groupsByNode.values()) {
    for (const group of groups) {
      memberCount.set(group, (memberCount.get(group) ?? 0) + 1);
    }
  }

  const elements: C4Element[] = [
    ...clients.map((node): C4Element => ({
      id: node.id,
      kind: "person",
      name: node.name,
      componentCount: 1,
    })),
    ...architecture.systems.map((system): C4Element => ({
      id: system.id,
      kind: "system",
      name: system.name,
      componentCount: memberCount.get(system.id) ?? 0,
    })),
  ];
  const unassigned = memberCount.get(UNASSIGNED_ID) ?? 0;
  if (unassigned > 0) {
    elements.push({
      id: UNASSIGNED_ID,
      kind: "unassigned",
      name: UNASSIGNED_ID,
      componentCount: unassigned,
    });
  }

  const counts = new Map<string, number>();
  const endpointsOf = (nodeId: string): readonly string[] =>
    clientIds.has(nodeId) ? [nodeId] : (groupsByNode.get(nodeId) ?? []);
  for (const edge of architecture.edges) {
    for (const source of endpointsOf(edge.sourceNodeId)) {
      for (const target of endpointsOf(edge.targetNodeId)) {
        if (source !== target) {
          const key = `${source}\u0000${target}`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      }
    }
  }
  const relationships = [...counts].map(([key, connectionCount]): C4Relationship => {
    const [sourceId = "", targetId = ""] = key.split("\u0000");
    return { sourceId, targetId, connectionCount };
  });
  return { elements, relationships };
}
