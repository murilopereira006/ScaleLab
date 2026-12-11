import { RandomStreams } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { buildSimulationModel } from "../model/simulation-model";
import { chainInput } from "../testing/scenarios";
import { createArrivalSources, scaleProfile } from "./arrival-sources";

describe("scaleProfile", () => {
  it("multiplies every rate of the profile", () => {
    expect(scaleProfile({ kind: "constant", requestsPerSecond: 100 }, 0.25)).toEqual({
      kind: "constant",
      requestsPerSecond: 25,
    });
    expect(
      scaleProfile({ kind: "ramp", startRequestsPerSecond: 10, endRequestsPerSecond: 50 }, 2),
    ).toEqual({ kind: "ramp", startRequestsPerSecond: 20, endRequestsPerSecond: 100 });
    expect(
      scaleProfile(
        {
          kind: "spike",
          baseRequestsPerSecond: 10,
          peakRequestsPerSecond: 40,
          spikeStartMs: 1,
          spikeDurationMs: 2,
        },
        0.5,
      ),
    ).toMatchObject({ baseRequestsPerSecond: 5, peakRequestsPerSecond: 20 });
    expect(
      scaleProfile(
        {
          kind: "burst",
          baseRequestsPerSecond: 10,
          burstRequestsPerSecond: 40,
          burstPeriodMs: 100,
          burstDurationMs: 10,
        },
        0.5,
      ),
    ).toMatchObject({ baseRequestsPerSecond: 5, burstRequestsPerSecond: 20 });
  });
});

describe("createArrivalSources", () => {
  it("creates one source per class of the mix, with arrivals in order inside the workload", () => {
    const model = buildSimulationModel(
      chainInput({ ratePerSecond: 100, durationMs: 5000, arrivalModel: "deterministic" }),
    );

    const [source] = createArrivalSources(model, new RandomStreams(1));

    expect(source?.timesMs.length).toBeGreaterThan(450);
    expect(source?.timesMs.length).toBeLessThan(550);
    expect(source?.timesMs.every((time, index, all) => time >= (all[index - 1] ?? 0))).toBe(true);
    expect(source?.timesMs.at(-1)).toBeLessThanOrEqual(5000);
  });

  it("does not depend on the architecture, only on the seed and the class", () => {
    const small = buildSimulationModel(chainInput({ steps: 1, seed: 9 }));
    const large = buildSimulationModel(chainInput({ steps: 4, seed: 9, cores: 8 }));

    expect(createArrivalSources(small, new RandomStreams(9))[0]?.timesMs).toEqual(
      createArrivalSources(large, new RandomStreams(9))[0]?.timesMs,
    );
  });
});
