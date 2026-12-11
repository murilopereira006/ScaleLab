import {
  generateArrivalTimes,
  type RandomStreams,
  type SimulationInput,
} from "@scalelab/simulation-core";
import type { SimulationModel } from "../model/simulation-model";

type WorkloadProfile = SimulationInput["workload"]["profile"];

/** The arrivals of one request class, in ascending order of time. */
export interface ArrivalSource {
  readonly classIndex: number;
  readonly timesMs: readonly number[];
  /** Index of the next arrival that has not been released yet. */
  cursor: number;
}

/** The profile with every rate multiplied by `factor`, which is the share of one class. */
export function scaleProfile(profile: WorkloadProfile, factor: number): WorkloadProfile {
  switch (profile.kind) {
    case "constant":
      return { ...profile, requestsPerSecond: profile.requestsPerSecond * factor };
    case "ramp":
      return {
        ...profile,
        startRequestsPerSecond: profile.startRequestsPerSecond * factor,
        endRequestsPerSecond: profile.endRequestsPerSecond * factor,
      };
    case "spike":
      return {
        ...profile,
        baseRequestsPerSecond: profile.baseRequestsPerSecond * factor,
        peakRequestsPerSecond: profile.peakRequestsPerSecond * factor,
      };
    case "burst":
      return {
        ...profile,
        baseRequestsPerSecond: profile.baseRequestsPerSecond * factor,
        burstRequestsPerSecond: profile.burstRequestsPerSecond * factor,
      };
  }
}

/**
 * One independent arrival process per request class in the mix. Each draws from a stream named
 * after its class, so changing the architecture, or adding a class, does not change the
 * arrivals of the others (common random numbers).
 */
export function createArrivalSources(
  model: SimulationModel,
  streams: RandomStreams,
  maxArrivalsPerSource?: number,
): ArrivalSource[] {
  const { workload } = model.input;
  const totalWeight = workload.classMix.reduce((sum, share) => sum + share.weight, 0);

  return workload.classMix.flatMap((share): ArrivalSource[] => {
    const requestClass = model.classes.find((candidate) => candidate.id === share.requestClassId);
    if (requestClass === undefined) {
      return [];
    }
    const timesMs = generateArrivalTimes({
      profile: scaleProfile(workload.profile, share.weight / totalWeight),
      durationMs: workload.durationMs,
      model: workload.arrivalModel,
      stream: streams.stream(`arrivals:${requestClass.id}`),
      ...(maxArrivalsPerSource === undefined ? {} : { maxArrivals: maxArrivalsPerSource }),
    });
    return [{ classIndex: requestClass.index, timesMs, cursor: 0 }];
  });
}
