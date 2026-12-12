import { componentTypeIdSchema, defineNodeDefinition, portIdSchema } from "@scalelab/application";
import { z } from "zod";

export const MESSAGE_QUEUE_TYPE_ID = componentTypeIdSchema.parse("message-queue");

export const messageQueueConfigSchema = z.object({
  /** Messages the queue can hold. When full, publishers are told to back off. */
  maxMessages: z.number().int().positive(),
  /** How long an undelivered message is kept before it expires, in milliseconds. */
  retentionMs: z.number().positive(),
});
export type MessageQueueConfig = z.infer<typeof messageQueueConfigSchema>;

export const messageQueueDefinition = defineNodeDefinition<MessageQueueConfig>({
  type: MESSAGE_QUEUE_TYPE_ID,
  displayName: "Message queue",
  description: "Bounded queue that decouples publishers from the workers consuming messages.",
  category: "messaging",
  ports: [
    {
      id: portIdSchema.parse("publish"),
      name: "Published messages",
      direction: "input",
      kind: "message",
    },
    {
      id: portIdSchema.parse("deliver"),
      name: "Delivered messages",
      direction: "output",
      kind: "message",
    },
  ],
  configSchema: messageQueueConfigSchema,
  defaultConfig: { maxMessages: 10_000, retentionMs: 3_600_000 },
  isSimulatable: true,
  simulationModel: {
    analytical: ["asyncPath"],
    discreteEvent: ["asynchronousMessages"],
    documentation: "discrete-event-engine.md",
  },
  costModel: {
    models: ["queue"],
    note: "Charged by the million messages it handles.",
  },
});
