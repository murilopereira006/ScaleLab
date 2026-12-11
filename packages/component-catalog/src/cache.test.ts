import { describe, expect, it } from "vitest";
import { cacheConfigSchema, cacheDefinition } from "./cache";

describe("cacheDefinition", () => {
  it("accepts a cache whose items never expire, stated explicitly as null", () => {
    const result = cacheConfigSchema.safeParse({ ...cacheDefinition.defaultConfig, ttlMs: null });

    expect(result.success).toBe(true);
  });

  it("requires the ttl to be declared", () => {
    const withoutTtl = Object.fromEntries(
      Object.entries(cacheDefinition.defaultConfig).filter(
        ([settingName]) => settingName !== "ttlMs",
      ),
    );

    expect(cacheConfigSchema.safeParse(withoutTtl).success).toBe(false);
  });

  it("accepts a uniform popularity distribution (exponent zero)", () => {
    const result = cacheConfigSchema.safeParse({
      ...cacheDefinition.defaultConfig,
      zipfExponent: 0,
    });

    expect(result.success).toBe(true);
  });

  it.each([
    { keyspaceSize: 0 },
    { keyspaceSize: 10.5 },
    { zipfExponent: -0.1 },
    { itemSizeBytes: 0 },
    { memoryBytes: 0 },
    { ttlMs: 0 },
  ])("rejects %j", (invalidOverride) => {
    const result = cacheConfigSchema.safeParse({
      ...cacheDefinition.defaultConfig,
      ...invalidOverride,
    });

    expect(result.success).toBe(false);
  });

  it("takes lookups from callers", () => {
    expect(cacheDefinition.ports.map((port) => [port.direction, port.kind])).toEqual([
      ["input", "cache"],
    ]);
  });
});
