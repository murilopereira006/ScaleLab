import { componentTypeIdSchema, defineNodeDefinition, portIdSchema } from "@scalelab/application";
import { z } from "zod";

export const TRAFFIC_GENERATOR_TYPE_ID = componentTypeIdSchema.parse("traffic-generator");

/**
 * The entry point of the traffic. It has no settings of its own: the arrival rate, the class
 * mix and the duration belong to the scenario's workload, so the same architecture can be
 * tested under many workloads.
 */
export const trafficGeneratorConfigSchema = z.object({}).strict();
export type TrafficGeneratorConfig = z.infer<typeof trafficGeneratorConfigSchema>;

export const trafficGeneratorDefinition = defineNodeDefinition<TrafficGeneratorConfig>({
  type: TRAFFIC_GENERATOR_TYPE_ID,
  displayName: "Traffic generator",
  description: "Origin of the simulated requests, driven by the scenario workload.",
  category: "traffic",
  ports: [
    {
      id: portIdSchema.parse("requests"),
      name: "Requests",
      direction: "output",
      kind: "request",
    },
  ],
  configSchema: trafficGeneratorConfigSchema,
  defaultConfig: {},
  isSimulatable: true,
  simulationModel: {
    analytical: ["flow"],
    discreteEvent: ["arrivals"],
    documentation: "discrete-event-engine.md",
  },
  costModel: {
    models: ["none"],
    note: "The client is the origin of the load, not something that is bought.",
  },
});
