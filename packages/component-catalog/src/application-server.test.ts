import { describe, expect, it } from "vitest";
import { applicationServerConfigSchema, applicationServerDefinition } from "./application-server";
import { loadBalancerConfigSchema, loadBalancerDefinition } from "./load-balancer";

describe("applicationServerDefinition", () => {
  it.each([
    { replicas: 0 },
    { coresPerReplica: 0 },
    { maxConcurrencyPerReplica: 0 },
    { maxQueueLengthPerReplica: -1 },
    { replicas: 1.5 },
  ])("rejects %j", (invalidOverride) => {
    const result = applicationServerConfigSchema.safeParse({
      ...applicationServerDefinition.defaultConfig,
      ...invalidOverride,
    });

    expect(result.success).toBe(false);
  });

  it("allows a queue of length zero, meaning no waiting room", () => {
    const result = applicationServerConfigSchema.safeParse({
      ...applicationServerDefinition.defaultConfig,
      maxQueueLengthPerReplica: 0,
    });

    expect(result.success).toBe(true);
  });

  it("receives requests and can call every kind of dependency", () => {
    const outputKinds = applicationServerDefinition.ports
      .filter((port) => port.direction === "output")
      .map((port) => port.kind)
      .sort();

    expect(outputKinds).toEqual(["cache", "message", "request", "sql"]);
  });
});

describe("loadBalancerDefinition", () => {
  it("accepts every declared strategy and rejects unknown ones", () => {
    expect(loadBalancerConfigSchema.safeParse({ strategy: "weighted" }).success).toBe(true);
    expect(loadBalancerConfigSchema.safeParse({ strategy: "random" }).success).toBe(false);
  });

  it("forwards request traffic from one input to one output", () => {
    expect(loadBalancerDefinition.ports.map((port) => [port.direction, port.kind])).toEqual([
      ["input", "request"],
      ["output", "request"],
    ]);
  });
});
