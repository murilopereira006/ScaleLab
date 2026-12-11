import type { EngineInfo } from "@scalelab/simulation-core";

/** Version of the engine and of each model it uses. Bump the matching entry when results change. */
export const DES_ENGINE_INFO: EngineInfo = {
  name: "discrete-event",
  version: "1.0.0",
  modelVersions: {
    arrivals: "1",
    serviceTime: "1",
    requestLifecycle: "1",
    hostProcessorSharing: "1",
    cacheHitRatio: "2",
    database: "1",
    asynchronousMessages: "3",
    failureInjection: "1",
    executionLimits: "1",
    cancellation: "1",
    loadBalancing: "1",
    workloadModels: "1",
  },
};
