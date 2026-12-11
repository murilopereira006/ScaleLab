import { describe, expect, it } from "vitest";
import { physicalServerConfigSchema, physicalServerDefinition } from "./physical-server";
import { trafficGeneratorConfigSchema, trafficGeneratorDefinition } from "./traffic-generator";

describe("trafficGeneratorDefinition", () => {
  it("exposes a single request output", () => {
    expect(trafficGeneratorDefinition.ports.map((port) => [port.direction, port.kind])).toEqual([
      ["output", "request"],
    ]);
  });

  it("rejects settings that belong to the workload", () => {
    expect(trafficGeneratorConfigSchema.safeParse({ requestsPerSecond: 100 }).success).toBe(false);
  });
});

describe("physicalServerDefinition", () => {
  it("has no ports because it is a container for other nodes", () => {
    expect(physicalServerDefinition.ports).toEqual([]);
  });

  it("starts with explicit capacity for every resource pool", () => {
    expect(Object.keys(physicalServerDefinition.defaultConfig).sort()).toEqual([
      "cpuCores",
      "diskCapacityBytes",
      "diskIops",
      "memoryBytes",
      "networkBandwidthBitsPerSecond",
    ]);
  });

  it("rejects a server without CPU", () => {
    const result = physicalServerConfigSchema.safeParse({
      ...physicalServerDefinition.defaultConfig,
      cpuCores: 0,
    });

    expect(result.success).toBe(false);
  });
});
