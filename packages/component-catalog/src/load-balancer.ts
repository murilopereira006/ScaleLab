import { componentTypeIdSchema, defineNodeDefinition, portIdSchema } from "@scalelab/application";
import { z } from "zod";

export const LOAD_BALANCER_TYPE_ID = componentTypeIdSchema.parse("load-balancer");

export const LOAD_BALANCING_STRATEGIES = ["round-robin", "least-connections", "weighted"] as const;

/**
 * The balancer is transparent: it adds no step to a request class path and only decides which
 * replica of the next node receives each request. The weights of the weighted strategy belong to
 * the connections that leave the balancer (`replicaWeights`), not to the balancer.
 * Whether a replica is healthy is state of a simulation run, never configuration.
 */
export const loadBalancerConfigSchema = z.object({
  strategy: z.enum(LOAD_BALANCING_STRATEGIES),
  /**
   * Whether the balancer takes a replica that went down out of rotation, and brings it back
   * after it recovers. Off by default: the balancer then keeps sending calls to a dead replica.
   */
  healthCheckEnabled: z.boolean(),
  /** Time from a replica going down to the balancer taking it out of rotation. */
  healthCheckDetectionMs: z.number().nonnegative(),
  /** Time from a replica coming back to the balancer putting it back in rotation. */
  healthCheckRecoveryMs: z.number().nonnegative(),
});
export type LoadBalancerConfig = z.infer<typeof loadBalancerConfigSchema>;

export const loadBalancerDefinition = defineNodeDefinition<LoadBalancerConfig>({
  type: LOAD_BALANCER_TYPE_ID,
  displayName: "Load balancer",
  description: "Spreads requests across the replicas of the next component.",
  category: "networking",
  ports: [
    { id: portIdSchema.parse("requests"), name: "Requests", direction: "input", kind: "request" },
    {
      id: portIdSchema.parse("balanced-requests"),
      name: "Balanced requests",
      direction: "output",
      kind: "request",
    },
  ],
  configSchema: loadBalancerConfigSchema,
  defaultConfig: {
    strategy: "round-robin",
    healthCheckEnabled: false,
    healthCheckDetectionMs: 3000,
    healthCheckRecoveryMs: 3000,
  },
  isSimulatable: true,
  simulationModel: {
    analytical: ["loadBalancing"],
    discreteEvent: ["loadBalancing"],
    documentation: "analytical-engine.md",
  },
  costModel: {
    models: ["network"],
    note: "Charged for the traffic that leaves it; its own capacity is not modeled.",
  },
});
