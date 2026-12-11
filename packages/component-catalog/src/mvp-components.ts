import { ComponentRegistry, type AnyNodeDefinition } from "@scalelab/application";
import { applicationServerDefinition } from "./application-server";
import { cacheDefinition } from "./cache";
import { loadBalancerDefinition } from "./load-balancer";
import { messageQueueDefinition } from "./message-queue";
import { physicalServerDefinition } from "./physical-server";
import { sqlDatabaseDefinition } from "./sql-database";
import { trafficGeneratorDefinition } from "./traffic-generator";
import { workerDefinition } from "./worker";

/** The eight components available in the MVP, in palette order. */
export const MVP_COMPONENT_DEFINITIONS: readonly AnyNodeDefinition[] = [
  trafficGeneratorDefinition,
  physicalServerDefinition,
  loadBalancerDefinition,
  applicationServerDefinition,
  cacheDefinition,
  sqlDatabaseDefinition,
  messageQueueDefinition,
  workerDefinition,
];

export function createMvpComponentRegistry(): ComponentRegistry {
  const registry = new ComponentRegistry();
  MVP_COMPONENT_DEFINITIONS.forEach((definition) => {
    registry.register(definition);
  });
  return registry;
}
