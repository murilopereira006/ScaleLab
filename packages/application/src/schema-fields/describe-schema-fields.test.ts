import { describe, expect, it } from "vitest";
import { z } from "zod";
import { describeKey, describeSchemaFields } from "./describe-schema-fields";

describe("describeKey", () => {
  it.each([
    ["memoryBytes", "Memory", "bytes"],
    ["ttlMs", "TTL", "ms"],
    ["diskIops", "Disk", "IOPS"],
    ["cpuCores", "CPU", "cores"],
    ["networkBandwidthBitsPerSecond", "Network bandwidth", "bit/s"],
    ["peakRequestsPerSecond", "Peak", "requests/s"],
    ["maxQueueLengthPerReplica", "Max queue length per replica", null],
    ["replicas", "Replicas", null],
  ])("%s -> %s (%s)", (key, label, unit) => {
    expect(describeKey(key)).toEqual({ label, unit });
  });
});

describe("describeSchemaFields", () => {
  const schema = z.object({
    replicas: z.number().int().positive(),
    zipfExponent: z.number().nonnegative(),
    ttlMs: z.number().positive().nullable(),
    strategy: z.enum(["round-robin", "weighted"]),
    isEnabled: z.boolean(),
    nested: z.object({ a: z.number() }),
    weights: z.array(z.number().positive()).default([]),
    names: z.array(z.string()),
  });
  const fields = describeSchemaFields(schema);
  const byKey = (key: string) => fields.find((field) => field.key === key);

  it("describes integers with an exclusive minimum", () => {
    expect(byKey("replicas")).toMatchObject({
      kind: "integer",
      minimum: 0,
      isMinimumExclusive: true,
      isNullable: false,
    });
  });

  it("describes numbers with an inclusive minimum", () => {
    expect(byKey("zipfExponent")).toMatchObject({
      kind: "number",
      minimum: 0,
      isMinimumExclusive: false,
    });
  });

  it("describes a nullable number with its unit", () => {
    expect(byKey("ttlMs")).toMatchObject({ kind: "number", isNullable: true, unit: "ms" });
  });

  it("describes enums with their options", () => {
    expect(byKey("strategy")).toMatchObject({
      kind: "enum",
      options: ["round-robin", "weighted"],
    });
  });

  it("describes booleans", () => {
    expect(byKey("isEnabled")?.kind).toBe("boolean");
  });

  it("describes a list of numbers, with the bound of its items", () => {
    expect(byKey("weights")).toMatchObject({
      kind: "number-list",
      isNullable: false,
      minimum: 0,
      isMinimumExclusive: true,
    });
  });

  it("skips lists of anything but numbers", () => {
    expect(byKey("names")).toBeUndefined();
  });

  it("skips nested objects, which need a dedicated editor", () => {
    expect(byKey("nested")).toBeUndefined();
  });

  it("returns no fields for a schema without properties", () => {
    expect(describeSchemaFields(z.object({}))).toEqual([]);
  });
});
