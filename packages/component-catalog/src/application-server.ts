import { componentTypeIdSchema, defineNodeDefinition, portIdSchema } from "@scalelab/application";
import { z } from "zod";

export const APPLICATION_SERVER_TYPE_ID = componentTypeIdSchema.parse("application-server");

export const applicationServerConfigSchema = z.object({
  replicas: z.number().int().positive(),
  coresPerReplica: z.number().positive(),
  /** Requests a replica handles at once. A caller waiting on a dependency still holds a slot. */
  maxConcurrencyPerReplica: z.number().int().positive(),
  /** Requests allowed to wait for a free slot. When full, new requests are rejected (503). */
  maxQueueLengthPerReplica: z.number().int().nonnegative(),
});
export type ApplicationServerConfig = z.infer<typeof applicationServerConfigSchema>;

export const applicationServerDefinition = defineNodeDefinition<ApplicationServerConfig>({
  type: APPLICATION_SERVER_TYPE_ID,
  displayName: "Application server",
  description: "Runs business logic on replicated instances and calls its dependencies.",
  category: "compute",
  ports: [
    { id: portIdSchema.parse("requests"), name: "Requests", direction: "input", kind: "request" },
    {
      id: portIdSchema.parse("downstream-requests"),
      name: "Downstream requests",
      direction: "output",
      kind: "request",
    },
    { id: portIdSchema.parse("queries"), name: "Queries", direction: "output", kind: "sql" },
    {
      id: portIdSchema.parse("cache-lookups"),
      name: "Cache lookups",
      direction: "output",
      kind: "cache",
    },
    {
      id: portIdSchema.parse("publish"),
      name: "Published messages",
      direction: "output",
      kind: "message",
    },
  ],
  configSchema: applicationServerConfigSchema,
  defaultConfig: {
    replicas: 1,
    coresPerReplica: 2,
    maxConcurrencyPerReplica: 100,
    maxQueueLengthPerReplica: 200,
  },
  isSimulatable: true,
  simulationModel: {
    analytical: ["queueing", "flow"],
    discreteEvent: ["requestLifecycle", "serviceTime"],
    documentation: "analytical-engine.md",
  },
  costModel: {
    models: ["compute", "network"],
    note: "Cores and memory kept for the replicas, and what it sends out to the internet.",
  },
});
