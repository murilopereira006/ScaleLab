import { componentTypeIdSchema, defineNodeDefinition, portIdSchema } from "@scalelab/application";
import { z } from "zod";

export const LOAD_BALANCER_TYPE_ID = componentTypeIdSchema.parse("load-balancer");

export const LOAD_BALANCING_STRATEGIES = ["round-robin", "least-connections", "weighted"] as const;

/**
 * The balancer is transparent: it adds no step to a request class path and only decides which
 * replica of the next node receives each request.
 */
export const loadBalancerConfigSchema = z.object({
  strategy: z.enum(LOAD_BALANCING_STRATEGIES),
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
  defaultConfig: { strategy: "round-robin" },
  isSimulatable: true,
  simulationModel: {
    analytical: ["loadBalancing"],
    discreteEvent: ["loadBalancing"],
    documentation: "analytical-engine.md",
  },
});
