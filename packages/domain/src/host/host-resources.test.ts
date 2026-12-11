import { describe, expect, it } from "vitest";
import { nodeSchema } from "../architecture";
import { hostResourcesSchema, nodeResourceLimitsSchema } from "./host-resources";

const validHostResources = {
  cpuCores: 8,
  memoryBytes: 16_000_000_000,
  diskCapacityBytes: 512_000_000_000,
  diskIops: 3000,
  networkBandwidthBitsPerSecond: 1_000_000_000,
};

describe("hostResourcesSchema", () => {
  it("parses explicit pools for every resource", () => {
    expect(hostResourcesSchema.safeParse(validHostResources).success).toBe(true);
  });

  it("requires every pool to be declared", () => {
    const withoutDiskIops = Object.fromEntries(
      Object.entries(validHostResources).filter(([resourceName]) => resourceName !== "diskIops"),
    );

    expect(hostResourcesSchema.safeParse(withoutDiskIops).success).toBe(false);
  });

  it.each([0, -1, Number.POSITIVE_INFINITY])("rejects a pool of %s", (invalidValue) => {
    const result = hostResourcesSchema.safeParse({ ...validHostResources, cpuCores: invalidValue });

    expect(result.success).toBe(false);
  });
});

describe("nodeResourceLimitsSchema", () => {
  it("accepts a partial set of limits", () => {
    expect(nodeResourceLimitsSchema.safeParse({ cpuCores: 2 }).success).toBe(true);
    expect(nodeResourceLimitsSchema.safeParse({}).success).toBe(true);
  });

  it("rejects non-positive limits", () => {
    expect(nodeResourceLimitsSchema.safeParse({ memoryBytes: 0 }).success).toBe(false);
  });
});

describe("node nesting", () => {
  const baseNode = {
    id: "db",
    componentType: "sql-database",
    name: "Database",
    config: {},
  };

  it("accepts a node nested in a host with limits", () => {
    const result = nodeSchema.safeParse({
      ...baseNode,
      hostId: "server-1",
      resourceLimits: { cpuCores: 2 },
    });

    expect(result.success).toBe(true);
  });

  it("accepts a node that is not nested in any host", () => {
    expect(nodeSchema.safeParse(baseNode).success).toBe(true);
  });
});
