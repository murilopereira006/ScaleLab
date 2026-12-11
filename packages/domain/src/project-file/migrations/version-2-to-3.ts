import { isJsonObject, type JsonObject } from "../json-object";
import type { ProjectFileMigration } from "../project-file-migration";

/**
 * Health check settings a load balancer gets when an older file did not have them. They state
 * what older versions did: no health check. The times only matter once it is turned on.
 */
export const LOAD_BALANCER_HEALTH_CHECK_DEFAULTS = {
  healthCheckEnabled: false,
  healthCheckDetectionMs: 3000,
  healthCheckRecoveryMs: 3000,
} as const;

const LOAD_BALANCER_TYPE = "load-balancer";

function withDefaultWeights(edge: unknown): unknown {
  return isJsonObject(edge) && isJsonObject(edge["connection"])
    ? { ...edge, connection: { replicaWeights: [], ...edge["connection"] } }
    : edge;
}

function withHealthCheckDefaults(node: unknown): unknown {
  if (!isJsonObject(node) || node["componentType"] !== LOAD_BALANCER_TYPE) {
    return node;
  }
  const config = isJsonObject(node["config"]) ? node["config"] : {};
  return { ...node, config: { ...LOAD_BALANCER_HEALTH_CHECK_DEFAULTS, ...config } };
}

function migrateScenario(scenario: unknown): unknown {
  if (!isJsonObject(scenario) || !isJsonObject(scenario["architecture"])) {
    return scenario;
  }
  const { architecture } = scenario;
  const { nodes, edges } = architecture;
  return {
    ...scenario,
    architecture: {
      ...architecture,
      nodes: Array.isArray(nodes) ? nodes.map(withHealthCheckDefaults) : nodes,
      edges: Array.isArray(edges) ? edges.map(withDefaultWeights) : edges,
    },
  };
}

/**
 * Version 3 stores the settings of load balancing: the weights of the replicas of a target on
 * the connection that reaches it, and the health check on the balancer. Every edge gets an
 * explicit empty list of weights (equal shares) and every load balancer the explicit defaults
 * above, so a file from version 2 behaves exactly as before. Settings already present are kept.
 */
export const migrateVersion2To3: ProjectFileMigration = {
  fromVersion: 2,
  toVersion: 3,
  migrate: (previous: JsonObject): JsonObject => ({
    ...previous,
    scenario: migrateScenario(previous["scenario"]),
  }),
};
