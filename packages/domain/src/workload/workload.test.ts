import { describe, expect, it } from "vitest";
import { workloadSchema } from "./workload";

const baseWorkload = {
  durationMs: 60_000,
  classMix: [
    { requestClassId: "read", weight: 9 },
    { requestClassId: "write", weight: 1 },
  ],
  arrivalModel: "poisson",
};

function parseWithProfile(profile: unknown) {
  return workloadSchema.safeParse({ ...baseWorkload, profile });
}

describe("workloadSchema profiles", () => {
  it.each([
    { kind: "constant", requestsPerSecond: 100 },
    { kind: "ramp", startRequestsPerSecond: 10, endRequestsPerSecond: 500 },
    {
      kind: "spike",
      baseRequestsPerSecond: 100,
      peakRequestsPerSecond: 2000,
      spikeStartMs: 10_000,
      spikeDurationMs: 5000,
    },
    {
      kind: "burst",
      baseRequestsPerSecond: 50,
      burstRequestsPerSecond: 400,
      burstPeriodMs: 10_000,
      burstDurationMs: 1000,
    },
  ])("accepts a $kind profile", (profile) => {
    expect(parseWithProfile(profile).success).toBe(true);
  });

  it("rejects a negative rate", () => {
    expect(parseWithProfile({ kind: "constant", requestsPerSecond: -1 }).success).toBe(false);
  });

  it("rejects an unknown profile kind", () => {
    expect(parseWithProfile({ kind: "sinusoidal", requestsPerSecond: 1 }).success).toBe(false);
  });

  it("rejects a spike that outlasts the workload", () => {
    const result = parseWithProfile({
      kind: "spike",
      baseRequestsPerSecond: 100,
      peakRequestsPerSecond: 2000,
      spikeStartMs: 58_000,
      spikeDurationMs: 5000,
    });

    expect(result.success).toBe(false);
  });

  it("rejects a burst longer than its period", () => {
    const result = parseWithProfile({
      kind: "burst",
      baseRequestsPerSecond: 50,
      burstRequestsPerSecond: 400,
      burstPeriodMs: 1000,
      burstDurationMs: 2000,
    });

    expect(result.success).toBe(false);
  });
});

describe("workloadSchema class mix", () => {
  const constantProfile = { kind: "constant", requestsPerSecond: 100 };

  it("requires at least one request class", () => {
    const result = workloadSchema.safeParse({
      ...baseWorkload,
      profile: constantProfile,
      classMix: [],
    });

    expect(result.success).toBe(false);
  });

  it("rejects a repeated request class", () => {
    const result = workloadSchema.safeParse({
      ...baseWorkload,
      profile: constantProfile,
      classMix: [
        { requestClassId: "read", weight: 1 },
        { requestClassId: "read", weight: 2 },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("rejects non-positive weights", () => {
    const result = workloadSchema.safeParse({
      ...baseWorkload,
      profile: constantProfile,
      classMix: [{ requestClassId: "read", weight: 0 }],
    });

    expect(result.success).toBe(false);
  });
});
