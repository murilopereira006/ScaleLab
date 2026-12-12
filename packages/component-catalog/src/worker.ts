import { componentTypeIdSchema, defineNodeDefinition, portIdSchema } from "@scalelab/application";
import { z } from "zod";

export const WORKER_TYPE_ID = componentTypeIdSchema.parse("worker");

export const workerConfigSchema = z.object({
  replicas: z.number().int().positive(),
  coresPerReplica: z.number().positive(),
  /** Messages one replica processes at the same time. */
  concurrencyPerReplica: z.number().int().positive(),
});
export type WorkerConfig = z.infer<typeof workerConfigSchema>;

export const workerDefinition = defineNodeDefinition<WorkerConfig>({
  type: WORKER_TYPE_ID,
  displayName: "Worker",
  description: "Consumes messages from a queue and runs the asynchronous job behind them.",
  category: "compute",
  ports: [
    { id: portIdSchema.parse("jobs"), name: "Jobs", direction: "input", kind: "message" },
    { id: portIdSchema.parse("queries"), name: "Queries", direction: "output", kind: "sql" },
    {
      id: portIdSchema.parse("downstream-requests"),
      name: "Downstream requests",
      direction: "output",
      kind: "request",
    },
  ],
  configSchema: workerConfigSchema,
  defaultConfig: { replicas: 1, coresPerReplica: 1, concurrencyPerReplica: 4 },
  isSimulatable: true,
  simulationModel: {
    analytical: ["asyncPath", "queueing"],
    discreteEvent: ["asynchronousMessages", "requestLifecycle"],
    documentation: "analytical-engine.md",
  },
  costModel: {
    models: ["compute"],
    note: "Cores and memory kept for the replicas that consume the jobs.",
  },
});
