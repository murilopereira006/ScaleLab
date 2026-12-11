import { analyzeArchitecture, type AnalyticalResult } from "@scalelab/analytical-engine";
import {
  type ResourceKind,
  type SimulationInput,
  type UtilizationStatus,
} from "@scalelab/simulation-core";
import { createTrafficBatches, type TrafficBatch } from "../batches/traffic-batches";

const MILLISECONDS_PER_SECOND = 1000;

/** What one node did during one time step, as averages. */
export interface FluidNodeFrame {
  readonly nodeId: string;
  /** Requests (or jobs) that reached the node during the step: an expected count. */
  readonly arrivals: number;
  readonly arrivalRatePerSecond: number;
  readonly utilization: number;
  readonly status: UtilizationStatus;
  readonly worstResource: ResourceKind | null;
  /** Mean wait for a slot, in milliseconds. */
  readonly slotWaitMs: number;
  /** Share of the arrivals the node turned away. */
  readonly rejectionProbability: number;
}

/** What happened to the requests of one class during one time step, as expected values. */
export interface FluidClassFrame {
  readonly requestClassId: string;
  readonly requests: number;
  /** Expected requests that were answered: those that arrived minus those turned away. */
  readonly completed: number;
  readonly rejected: number;
  readonly meanLatencyMs: number;
}

export interface FluidFrame {
  readonly index: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly ratePerSecond: number;
  readonly nodes: readonly FluidNodeFrame[];
  readonly classes: readonly FluidClassFrame[];
}

export interface FluidOptions {
  /** Length of one step, in milliseconds. */
  readonly stepMs: number;
  /**
   * Extra delay, in milliseconds, that the calls over a connection take in this step, for
   * example the delay a discrete region measured. It is added to the latency of the connection.
   */
  readonly extraLatencyMs?: ReadonlyMap<string, number>;
}

/** The input as it looks to one step: the average rate of the step, held constant. */
export function inputForStep(
  input: SimulationInput,
  batch: TrafficBatch,
  extraLatencyMs: ReadonlyMap<string, number> = new Map(),
): SimulationInput {
  const lengthMs = batch.endMs - batch.startMs;
  const ratePerSecond = (batch.totalRequests * MILLISECONDS_PER_SECOND) / lengthMs;
  return {
    ...input,
    edges:
      extraLatencyMs.size === 0
        ? input.edges
        : input.edges.map((edge) => {
            const extra = extraLatencyMs.get(edge.id);
            return extra === undefined
              ? edge
              : {
                  ...edge,
                  connection: { ...edge.connection, latencyMs: edge.connection.latencyMs + extra },
                };
          }),
    workload: {
      ...input.workload,
      profile: { kind: "constant", requestsPerSecond: ratePerSecond },
      durationMs: lengthMs,
    },
  };
}

/**
 * The frame of one step, from the quasi-steady state of the architecture at the average rate of
 * the step: the analytical engine gives utilization, waits and rejections for that rate.
 */
export function fluidFrameOf(
  input: SimulationInput,
  batch: TrafficBatch,
  analysis: AnalyticalResult,
): FluidFrame {
  const lengthMs = batch.endMs - batch.startMs;
  const seconds = lengthMs / MILLISECONDS_PER_SECOND;
  const rejection = new Map(analysis.nodes.map((node) => [node.nodeId, node.rejectionProbability]));

  const nodes = analysis.nodes.map((node): FluidNodeFrame => {
    const worst = node.resources.find((usage) => usage.resource === node.worstResource);
    return {
      nodeId: node.nodeId,
      arrivals: node.arrivalRatePerSecond * seconds,
      arrivalRatePerSecond: node.arrivalRatePerSecond,
      utilization: worst?.utilization ?? 0,
      status: node.status,
      worstResource: node.worstResource,
      slotWaitMs: node.slotWaitMs,
      rejectionProbability: node.rejectionProbability,
    };
  });

  const classes = batch.classes.map((entry): FluidClassFrame => {
    const requestClass = input.requestClasses[entry.classIndex];
    const metrics = analysis.classes.find(
      (candidate) => candidate.requestClassId === entry.requestClassId,
    );
    // A request is turned away if any node on its path turns it away.
    const survival = [...new Set(requestClass?.steps.map((step) => step.nodeId) ?? [])].reduce(
      (product, nodeId) => product * (1 - (rejection.get(nodeId) ?? 0)),
      1,
    );
    return {
      requestClassId: entry.requestClassId,
      requests: entry.requests,
      completed: entry.requests * survival,
      rejected: entry.requests * (1 - survival),
      meanLatencyMs: metrics?.meanLatencyMs ?? 0,
    };
  });

  return {
    index: batch.index,
    startMs: batch.startMs,
    endMs: batch.endMs,
    ratePerSecond: batch.totalRequests / seconds,
    nodes,
    classes,
  };
}

/**
 * Simulates the architecture in time steps, without a single request: at each step the nodes are
 * in the state the analytical models give for the rate of that step. It is right for nodes that
 * are far from saturation, where queues are short and settle faster than the step.
 */
export function simulateFluid(input: SimulationInput, options: FluidOptions): FluidFrame[] {
  const cache = new Map<number, AnalyticalResult>();
  return createTrafficBatches(input, options.stepMs).map((batch) => {
    const stepInput = inputForStep(input, batch, options.extraLatencyMs);
    const rate =
      stepInput.workload.profile.kind === "constant"
        ? stepInput.workload.profile.requestsPerSecond
        : 0;
    // Steps at the same rate are the same analysis (a constant workload is analyzed once).
    const reusable = options.extraLatencyMs === undefined || options.extraLatencyMs.size === 0;
    const cached = reusable ? cache.get(rate) : undefined;
    const analysis = cached ?? analyzeArchitecture(stepInput);
    if (reusable) {
      cache.set(rate, analysis);
    }
    return fluidFrameOf(input, batch, analysis);
  });
}
