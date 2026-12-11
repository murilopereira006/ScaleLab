import { describe, expect, it } from "vitest";
import { requestClassSchema } from "./request-class";

const validRequestClass = {
  id: "read-profile",
  name: "Read profile",
  clientTimeoutMs: 2000,
  steps: [
    { nodeId: "app", cpuTimeMs: 5 },
    { nodeId: "db", cpuTimeMs: 2, diskIops: 1, connectionHoldTimeMs: 8, queryType: "point-read" },
  ],
};

describe("requestClassSchema", () => {
  it("parses a linear path and applies explicit defaults for omitted demands", () => {
    const parsed = requestClassSchema.parse(validRequestClass);

    expect(parsed.steps).toHaveLength(2);
    expect(parsed.steps[0]?.diskIops).toBe(0);
    expect(parsed.steps[0]?.connectionHoldTimeMs).toBe(0);
  });

  it("requires at least one step", () => {
    const result = requestClassSchema.safeParse({ ...validRequestClass, steps: [] });

    expect(result.success).toBe(false);
  });

  it("rejects negative demands", () => {
    const result = requestClassSchema.safeParse({
      ...validRequestClass,
      steps: [{ nodeId: "app", cpuTimeMs: -1 }],
    });

    expect(result.success).toBe(false);
  });

  it("rejects a non-positive client timeout", () => {
    expect(requestClassSchema.safeParse({ ...validRequestClass, clientTimeoutMs: 0 }).success).toBe(
      false,
    );
  });

  it("rejects an unknown query type", () => {
    const result = requestClassSchema.safeParse({
      ...validRequestClass,
      steps: [{ nodeId: "db", cpuTimeMs: 1, queryType: "full-scan" }],
    });

    expect(result.success).toBe(false);
  });

  it("does not model read ratios: read and write are separate request classes", () => {
    const result = requestClassSchema.parse({ ...validRequestClass, readRatio: 0.9 });

    expect("readRatio" in result).toBe(false);
  });
});
