import { describe, expect, it } from "vitest";
import { messageQueueConfigSchema, messageQueueDefinition } from "./message-queue";
import { workerConfigSchema, workerDefinition } from "./worker";

describe("messageQueueDefinition", () => {
  it.each([{ maxMessages: 0 }, { maxMessages: 1.5 }, { retentionMs: 0 }])(
    "rejects %j",
    (invalidOverride) => {
      const result = messageQueueConfigSchema.safeParse({
        ...messageQueueDefinition.defaultConfig,
        ...invalidOverride,
      });

      expect(result.success).toBe(false);
    },
  );

  it("is a bounded queue with one input and one output", () => {
    expect(messageQueueDefinition.ports.map((port) => port.direction)).toEqual(["input", "output"]);
  });
});

describe("workerDefinition", () => {
  it.each([{ replicas: 0 }, { coresPerReplica: 0 }, { concurrencyPerReplica: 0 }])(
    "rejects %j",
    (invalidOverride) => {
      const result = workerConfigSchema.safeParse({
        ...workerDefinition.defaultConfig,
        ...invalidOverride,
      });

      expect(result.success).toBe(false);
    },
  );

  it("consumes messages and calls databases or other services", () => {
    const kinds = workerDefinition.ports.map((port) => `${port.direction}:${port.kind}`);

    expect(kinds).toEqual(["input:message", "output:sql", "output:request"]);
  });
});
