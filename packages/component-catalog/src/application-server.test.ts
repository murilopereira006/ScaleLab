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
    const defaults = loadBalancerDefinition.defaultConfig;

    expect(loadBalancerConfigSchema.safeParse({ ...defaults, strategy: "weighted" }).success).toBe(
      true,
    );
    expect(loadBalancerConfigSchema.safeParse({ ...defaults, strategy: "random" }).success).toBe(
      false,
    );
  });

  it("forwards request traffic from one input to one output", () => {
    expect(loadBalancerDefinition.ports.map((port) => [port.direction, port.kind])).toEqual([
      ["input", "request"],
      ["output", "request"],
    ]);
  });
});

describe("load balancer health check settings", () => {
  const defaults = loadBalancerDefinition.defaultConfig;

  it("starts with the health check off, as before the setting existed", () => {
    expect(defaults.healthCheckEnabled).toBe(false);
    expect(defaults.healthCheckDetectionMs).toBe(3000);
    expect(defaults.healthCheckRecoveryMs).toBe(3000);
  });

  it("rejects times that are negative or not numbers, and accepts zero (immediate)", () => {
    const parse = (override: object) =>
      loadBalancerConfigSchema.safeParse({ ...defaults, ...override }).success;

    expect(parse({ healthCheckDetectionMs: 0, healthCheckRecoveryMs: 0 })).toBe(true);
    expect(parse({ healthCheckDetectionMs: -1 })).toBe(false);
    expect(parse({ healthCheckRecoveryMs: Number.NaN })).toBe(false);
    expect(parse({ healthCheckEnabled: "yes" })).toBe(false);
  });

  it("holds no run state: nothing about a replica being healthy is part of the settings", () => {
    expect(Object.keys(defaults).sort()).toEqual([
      "healthCheckDetectionMs",
      "healthCheckEnabled",
      "healthCheckRecoveryMs",
      "strategy",
    ]);
  });
});
