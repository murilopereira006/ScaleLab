import { DEFAULT_EDGE_CONNECTION } from "../../edge-connection";
import { isJsonObject, type JsonObject } from "../json-object";
import type { ProjectFileMigration } from "../project-file-migration";

function addConnectionToEdge(edge: unknown): unknown {
  return isJsonObject(edge) ? { connection: DEFAULT_EDGE_CONNECTION, ...edge } : edge;
}

function addConnectionsToEdges(scenario: unknown): unknown {
  if (!isJsonObject(scenario) || !isJsonObject(scenario["architecture"])) {
    return scenario;
  }
  const { architecture } = scenario;
  const { edges } = architecture;
  if (!Array.isArray(edges)) {
    return scenario;
  }
  return { ...scenario, architecture: { ...architecture, edges: edges.map(addConnectionToEdge) } };
}

/**
 * Version 2 adds the connection settings of every edge (network and retry behavior) and the
 * canvas layout. Existing edges receive the defaults, which reproduce version 1 behavior:
 * no retries and no per-edge timeout.
 */
export const migrateVersion1To2: ProjectFileMigration = {
  fromVersion: 1,
  toVersion: 2,
  migrate: (previous: JsonObject): JsonObject => ({
    ...previous,
    scenario: addConnectionsToEdges(previous["scenario"]),
    layout: previous["layout"] ?? { nodePositions: {} },
  }),
};
