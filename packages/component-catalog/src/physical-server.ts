import {
  componentTypeIdSchema,
  defineNodeDefinition,
  hostResourcesSchema,
} from "@scalelab/application";
import type { z } from "zod";

export const PHYSICAL_SERVER_TYPE_ID = componentTypeIdSchema.parse("physical-server");

const BYTES_PER_GIBIBYTE = 1024 ** 3;

/** Resource pools that every node nested in the server shares. */
export const physicalServerConfigSchema = hostResourcesSchema;
export type PhysicalServerConfig = z.infer<typeof physicalServerConfigSchema>;

export const physicalServerDefinition = defineNodeDefinition<PhysicalServerConfig>({
  type: PHYSICAL_SERVER_TYPE_ID,
  displayName: "Physical server",
  description:
    "A machine whose CPU, memory, disk and network are shared by the nodes nested in it.",
  category: "infrastructure",
  ports: [],
  configSchema: physicalServerConfigSchema,
  defaultConfig: {
    cpuCores: 4,
    memoryBytes: 16 * BYTES_PER_GIBIBYTE,
    diskCapacityBytes: 512 * BYTES_PER_GIBIBYTE,
    diskIops: 3000,
    networkBandwidthBitsPerSecond: 1_000_000_000,
  },
  isSimulatable: true,
  simulationModel: {
    analytical: ["hostContention"],
    discreteEvent: ["hostProcessorSharing"],
    documentation: "discrete-event-engine.md",
  },
  costModel: {
    models: ["compute", "storage", "on-premise"],
    note: "The machine is bought or rented by its cores, memory and disk; the components nested in it share them and are not charged again.",
  },
});
