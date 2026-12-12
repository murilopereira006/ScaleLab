import { describe, expect, it } from "vitest";
import { evaluateSlo, listObjectives, sloSpecSchema, type SloSpec } from "./slo";

const latency = (target: number): SloSpec => ({
  kind: "objective",
  id: "latency",
  name: "Fast",
  metric: "latency-p95-ms",
  target,
});
const availability = (target: number): SloSpec => ({
  kind: "objective",
  id: "availability",
  name: "Up",
  metric: "availability",
  target,
});

describe("evaluating an objective", () => {
  it("is met when a metric to keep low is at or under the target", () => {
    expect(evaluateSlo(latency(200), { "latency-p95-ms": 200 }).status).toBe("met");
    expect(evaluateSlo(latency(200), { "latency-p95-ms": 201 }).status).toBe("violated");
  });

  it("is met when a metric to keep high is at or over the target", () => {
    expect(evaluateSlo(availability(0.999), { availability: 0.999 }).status).toBe("met");
    expect(evaluateSlo(availability(0.999), { availability: 0.99 }).status).toBe("violated");
  });

  it("is unknown, not met, when the metric was not measured or is not a number", () => {
    expect(evaluateSlo(latency(200), {}).status).toBe("unknown");
    expect(evaluateSlo(latency(200), { "latency-p95-ms": Number.NaN }).status).toBe("unknown");
  });

  it("says what was measured against what", () => {
    expect(evaluateSlo(latency(200), { "latency-p95-ms": 250 })).toMatchObject({
      measured: 250,
      target: 200,
      metric: "latency-p95-ms",
    });
  });
});

describe("evaluating composite objectives", () => {
  const all: SloSpec = {
    kind: "all",
    id: "all",
    name: "Both",
    parts: [latency(200), availability(0.99)],
  };
  const any: SloSpec = {
    kind: "any",
    id: "any",
    name: "Either",
    parts: [latency(200), availability(0.99)],
  };

  it("needs every part for `all`, and says which ones failed", () => {
    expect(evaluateSlo(all, { "latency-p95-ms": 100, availability: 0.995 }).status).toBe("met");
    const failed = evaluateSlo(all, { "latency-p95-ms": 300, availability: 0.995 });
    expect(failed.status).toBe("violated");
    expect(failed.parts?.map((part) => part.status)).toEqual(["violated", "met"]);
  });

  it("needs one part for `any`", () => {
    expect(evaluateSlo(any, { "latency-p95-ms": 300, availability: 0.995 }).status).toBe("met");
    expect(evaluateSlo(any, { "latency-p95-ms": 300, availability: 0.5 }).status).toBe("violated");
  });

  it("leaves a result unknown only when the unknown part could change it", () => {
    // `all`: a violation already decides it; otherwise an unknown part keeps it open.
    expect(evaluateSlo(all, { "latency-p95-ms": 300 }).status).toBe("violated");
    expect(evaluateSlo(all, { "latency-p95-ms": 100 }).status).toBe("unknown");
    // `any`: a met part already decides it; otherwise an unknown part keeps it open.
    expect(evaluateSlo(any, { "latency-p95-ms": 100 }).status).toBe("met");
    expect(evaluateSlo(any, { "latency-p95-ms": 300 }).status).toBe("unknown");
  });

  it("nests, and lists the objectives inside", () => {
    const nested: SloSpec = {
      kind: "all",
      id: "root",
      name: "Service",
      parts: [any, latency(500)],
    };
    expect(listObjectives(nested).map((objective) => objective.metric)).toEqual([
      "latency-p95-ms",
      "availability",
      "latency-p95-ms",
    ]);
    expect(evaluateSlo(nested, { "latency-p95-ms": 100, availability: 0.5 }).status).toBe("met");
  });
});

describe("the schema of an objective", () => {
  it("reads objectives and composites, and refuses a ratio above one", () => {
    expect(
      sloSpecSchema.safeParse({ kind: "all", id: "a", name: "A", parts: [latency(10)] }).success,
    ).toBe(true);
    expect(sloSpecSchema.safeParse(availability(1.5)).success).toBe(false);
    expect(sloSpecSchema.safeParse(latency(-1)).success).toBe(false);
    expect(sloSpecSchema.safeParse({ kind: "all", id: "a", name: "A", parts: [] }).success).toBe(
      false,
    );
    expect(sloSpecSchema.safeParse({ ...latency(1), metric: "nothing" }).success).toBe(false);
  });
});
