import { analyzeArchitecture, type AnalyticalResult } from "@scalelab/analytical-engine";
import {
  createDiscreteEventSession,
  type DiscreteEventResult,
  type DiscreteEventSnapshot,
  type SimulationOptions,
} from "@scalelab/des-engine";
import {
  detectBottleneck,
  type BottleneckReport,
  type EngineInfo,
  type EngineResult,
  type NodeMetrics,
  type SimulationInput,
} from "@scalelab/simulation-core";
import { createTrafficBatches, type TrafficBatch } from "../batches/traffic-batches";
import { fluidFrameOf, inputForStep } from "../fluid/fluid-simulation";
import { planModes, type ModePlan, type SimulationMode } from "../planner/mode-planner";
import {
  buildRegion,
  createRegionArrivals,
  type ClassSplit,
  type Region,
} from "../region/build-region";

const MILLISECONDS_PER_SECOND = 1000;

export const HYBRID_ENGINE_INFO: EngineInfo = {
  name: "hybrid",
  version: "0.1.0",
  modelVersions: {
    trafficBatches: "1",
    fluid: "1",
    modePlanner: "1",
    boundaryCoupling: "1",
  },
};

export interface HybridOptions {
  /** Length of a time step, in milliseconds. Default: a tenth of the run, at most 100 ms. */
  readonly stepMs?: number;
  /** Utilization from which a node is simulated request by request. */
  readonly busyThreshold?: number;
  /** Options of the discrete region (service times, limits, failures). */
  readonly des?: Omit<SimulationOptions, "arrivalSchedule">;
}

/** What one node did in a step, and where the figure comes from. */
export interface HybridNodeFrame {
  readonly nodeId: string;
  readonly mode: SimulationMode;
  /** Calls that reached the node in the step. Counted in discrete mode, expected in fluid mode. */
  readonly arrivals: number;
  readonly utilization: number;
  /** Calls the node turned away in the step. */
  readonly rejections: number;
}

export interface HybridClassFrame {
  readonly requestClassId: string;
  /** Requests that arrived in the step (expected). */
  readonly requests: number;
  /** Requests expected to be answered, and to be lost, as seen in this step. */
  readonly completed: number;
  readonly rejected: number;
  readonly meanLatencyMs: number;
}

export interface HybridFrame {
  readonly index: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly ratePerSecond: number;
  readonly nodes: readonly HybridNodeFrame[];
  readonly classes: readonly HybridClassFrame[];
}

export interface HybridNodeMetrics extends NodeMetrics {
  readonly mode: SimulationMode;
  /** `estimated`: from the analytical models. `measured`: from the discrete-event run. */
  readonly source: "estimated" | "measured";
}

export interface HybridClassMetrics {
  readonly requestClassId: string;
  readonly arrivalRatePerSecond: number;
  readonly requests: number;
  readonly completed: number;
  readonly rejected: number;
  readonly meanLatencyMs: number;
}

export interface HybridResult extends EngineResult {
  readonly kind: "hybrid";
  readonly seed: number;
  readonly plan: ModePlan;
  readonly nodes: readonly HybridNodeMetrics[];
  readonly classes: readonly HybridClassMetrics[];
  readonly frames: readonly HybridFrame[];
  /** The result of the discrete region, or null when every node was fluid. */
  readonly region: DiscreteEventResult | null;
}

function defaultStepMs(input: SimulationInput): number {
  return Math.min(100, Math.max(1, input.workload.durationMs / 10));
}

/** The change of the cumulative counters of the discrete region over one step. */
function difference(next: DiscreteEventSnapshot, previous: DiscreteEventSnapshot) {
  return {
    classes: next.classes.map((entry, index) => {
      const before = previous.classes[index];
      return {
        arrived: entry.arrived - (before?.arrived ?? 0),
        completed: entry.completed - (before?.completed ?? 0),
        lost:
          entry.rejected +
          entry.timedOut +
          entry.failed -
          ((before?.rejected ?? 0) + (before?.timedOut ?? 0) + (before?.failed ?? 0)),
        latencySumMs: entry.latencySumMs - (before?.latencySumMs ?? 0),
      };
    }),
    nodes: new Map(
      next.nodes.map((entry) => {
        const before = previous.nodes.find((candidate) => candidate.nodeId === entry.nodeId);
        return [
          entry.nodeId,
          {
            arrivals: entry.arrivals - (before?.arrivals ?? 0),
            rejections: entry.rejections - (before?.rejections ?? 0),
            cpuBusyMs: entry.cpuBusyMs - (before?.cpuBusyMs ?? 0),
            cpuCores: entry.cpuCores,
            slotBusyMs: entry.slotBusyMs - (before?.slotBusyMs ?? 0),
            slots: entry.slots,
          },
        ] as const;
      }),
    ),
  };
}

/** The input as the fluid part sees it: each class keeps only the steps the region does not run. */
function fluidView(input: SimulationInput, region: Region): SimulationInput {
  const requestClasses = input.requestClasses.map((requestClass, classIndex) => {
    const regionSteps = new Set(region.splits[classIndex]?.regionSteps ?? []);
    const kept = requestClass.steps.filter((_, index) => !regionSteps.has(index));
    // A class needs a step: one that is entirely in the region keeps its first, whose load the
    // fluid analysis is not used for (the fluid frames of that class come from the region).
    return { ...requestClass, steps: kept.length === 0 ? requestClass.steps.slice(0, 1) : kept };
  });
  return { ...input, requestClasses };
}

function weightedMean(
  parts: readonly { readonly value: number; readonly weight: number }[],
): number {
  const total = parts.reduce((sum, part) => sum + part.weight, 0);
  return total === 0 ? 0 : parts.reduce((sum, part) => sum + part.value * part.weight, 0) / total;
}

/** The state of a hybrid run at one moment, as plain data: for inspection and for replanning. */
export interface HybridSnapshot {
  /** Virtual time of the end of the last step run. */
  readonly timeMs: number;
  readonly stepIndex: number;
  readonly stepCount: number;
  readonly isDone: boolean;
  /** How each node is simulated now. */
  readonly modes: Readonly<Record<string, SimulationMode>>;
  /** Totals since the start of the run, by class. */
  readonly classes: readonly {
    readonly requestClassId: string;
    readonly requests: number;
    readonly completed: number;
    readonly rejected: number;
  }[];
  /** The counters of the discrete region (cumulative), or null when there is none. */
  readonly region: DiscreteEventSnapshot | null;
  /** The last step run, or null before the first. */
  readonly lastFrame: HybridFrame | null;
}

/**
 * A hybrid run that goes one step at a time, so it can be looked at (a snapshot) between steps.
 * Runs with the nodes that are far from saturation as a flow and the busy ones, and their
 * neighbors, request by request (ADR 0012). In each step the discrete region runs up to the end of
 * the step and the fluid part is evaluated at the average rate of the step; what the region lost
 * and how long it took is combined with the fluid part of each class.
 */
export class HybridSession {
  private readonly stepMs: number;
  private readonly plan: ModePlan;
  private readonly analysis: AnalyticalResult;
  private readonly region: Region;
  private readonly view: SimulationInput;
  private readonly batches: ReturnType<typeof createTrafficBatches>;
  private readonly seconds: number;
  private readonly fluidNodeIds: ReadonlySet<string>;
  private readonly session: ReturnType<typeof createDiscreteEventSession> | null;
  private readonly regionClassIds: readonly string[];
  private readonly fullCache = new Map<number, AnalyticalResult>();
  private readonly viewCache = new Map<number, AnalyticalResult>();
  private readonly lastRegionLatency = new Map<string, number>();
  private readonly frames: HybridFrame[] = [];
  private previous: DiscreteEventSnapshot | null;

  constructor(
    private readonly input: SimulationInput,
    options: HybridOptions = {},
  ) {
    this.stepMs = options.stepMs ?? defaultStepMs(input);
    this.plan = planModes(input, options.busyThreshold);
    this.analysis = analyzeArchitecture(input);
    this.region = buildRegion(input, this.plan, this.analysis);
    const hasRegion = this.region.splits.some((split) => split.firstDiscreteStep !== null);
    this.batches = createTrafficBatches(input, this.stepMs);
    this.view = fluidView(input, this.region);
    this.seconds = input.workload.durationMs / MILLISECONDS_PER_SECOND;
    this.fluidNodeIds = new Set(
      input.nodes.filter((node) => this.plan.modes.get(node.id) === "fluid").map((node) => node.id),
    );
    this.session = hasRegion
      ? createDiscreteEventSession(this.region.input, {
          ...options.des,
          arrivalSchedule: createRegionArrivals(
            input,
            this.region,
            options.des?.maxArrivalsPerClass,
          ),
        })
      : null;
    this.regionClassIds = this.region.input.requestClasses.map((requestClass) => requestClass.id);
    this.previous = this.session?.snapshot() ?? null;
  }

  get isDone(): boolean {
    return this.frames.length >= this.batches.length;
  }

  /** Runs the next step. Returns it, or null when the run is over. */
  step(): HybridFrame | null {
    const batch = this.batches[this.frames.length];
    if (batch === undefined) {
      return null;
    }
    const frame = this.runStep(batch);
    this.frames.push(frame);
    return frame;
  }

  /** The state of the run now. Taking it changes nothing. */
  snapshot(): HybridSnapshot {
    const last = this.frames.at(-1) ?? null;
    return {
      timeMs: last?.endMs ?? 0,
      stepIndex: this.frames.length,
      stepCount: this.batches.length,
      isDone: this.isDone,
      modes: Object.fromEntries(this.plan.modes),
      classes: this.input.requestClasses.map((requestClass, index) => {
        const requests = this.frames.reduce(
          (sum, frame) => sum + (frame.classes[index]?.requests ?? 0),
          0,
        );
        const completed = this.frames.reduce(
          (sum, frame) => sum + (frame.classes[index]?.completed ?? 0),
          0,
        );
        return {
          requestClassId: requestClass.id,
          requests,
          completed,
          rejected: requests - completed,
        };
      }),
      region: this.session?.snapshot() ?? null,
      lastFrame: last,
    };
  }

  /** Runs what is left and returns the result of the whole run. */
  finish(): HybridResult {
    while (this.step() !== null) {
      // Each step is run by `step`.
    }
    this.session?.advanceTo(Number.POSITIVE_INFINITY);
    return this.buildResult(this.session?.finish() ?? null);
  }

  private analyze(
    cache: Map<number, AnalyticalResult>,
    source: SimulationInput,
    rate: number,
    stepInput: SimulationInput,
  ): AnalyticalResult {
    const cached = cache.get(rate);
    if (cached !== undefined) {
      return cached;
    }
    const result = analyzeArchitecture({ ...source, workload: stepInput.workload });
    cache.set(rate, result);
    return result;
  }

  private runStep(batch: TrafficBatch): HybridFrame {
    const { input, region } = this;
    const stepInput = inputForStep(input, batch);
    const rate =
      stepInput.workload.profile.kind === "constant"
        ? stepInput.workload.profile.requestsPerSecond
        : 0;
    const full = this.analyze(this.fullCache, input, rate, stepInput);
    const seen = this.analyze(this.viewCache, this.view, rate, stepInput);
    const fluidFrame = fluidFrameOf(input, batch, full);
    const viewFrame = fluidFrameOf(this.view, batch, seen);

    this.session?.advanceTo(batch.endMs);
    const next = this.session?.snapshot() ?? null;
    const delta = next !== null && this.previous !== null ? difference(next, this.previous) : null;
    this.previous = next;

    const nodes: HybridNodeFrame[] = input.nodes.map((node) => {
      const fluid = fluidFrame.nodes.find((entry) => entry.nodeId === node.id);
      if (this.fluidNodeIds.has(node.id) || delta === null) {
        return {
          nodeId: node.id,
          mode: "fluid",
          arrivals: fluid?.arrivals ?? 0,
          utilization: Number.isFinite(fluid?.utilization ?? 0) ? (fluid?.utilization ?? 0) : 0,
          rejections: (fluid?.arrivals ?? 0) * (fluid?.rejectionProbability ?? 0),
        };
      }
      const counters = delta.nodes.get(node.id);
      const lengthMs = batch.endMs - batch.startMs;
      const cpu =
        counters === undefined || counters.cpuCores === 0
          ? 0
          : counters.cpuBusyMs / (lengthMs * counters.cpuCores);
      const slots =
        counters === undefined || counters.slots === 0
          ? 0
          : counters.slotBusyMs / (lengthMs * counters.slots);
      return {
        nodeId: node.id,
        mode: "discrete",
        arrivals: counters?.arrivals ?? 0,
        utilization: Math.max(cpu, slots),
        rejections: counters?.rejections ?? 0,
      };
    });

    const classes: HybridClassFrame[] = input.requestClasses.map((requestClass, classIndex) => {
      const fluidPart = viewFrame.classes[classIndex];
      const split: ClassSplit | undefined = region.splits[classIndex];
      const requests = fluidPart?.requests ?? 0;
      const regional = delta?.classes[this.regionClassIds.indexOf(requestClass.id)];
      const entry = split?.entryProbability ?? 0;
      const lossRate =
        regional === undefined || regional.arrived === 0 ? 0 : regional.lost / regional.arrived;
      if (regional !== undefined && regional.completed > 0) {
        this.lastRegionLatency.set(requestClass.id, regional.latencySumMs / regional.completed);
      }
      const regionLatency = this.lastRegionLatency.get(requestClass.id) ?? 0;
      const survival = requests === 0 ? 1 : (fluidPart?.completed ?? 0) / requests;
      const completed = requests * survival * (1 - entry * lossRate);
      return {
        requestClassId: requestClass.id,
        requests,
        completed,
        rejected: requests - completed,
        meanLatencyMs:
          (fluidPart?.meanLatencyMs ?? 0) +
          (split?.firstDiscreteStep === null ? 0 : entry * regionLatency),
      };
    });

    return {
      index: batch.index,
      startMs: batch.startMs,
      endMs: batch.endMs,
      ratePerSecond: fluidFrame.ratePerSecond,
      nodes,
      classes,
    };
  }

  private buildResult(regionResult: DiscreteEventResult | null): HybridResult {
    const { input, plan, analysis, frames } = this;
    const nodeMetrics: HybridNodeMetrics[] = analysis.nodes.map((node): HybridNodeMetrics => {
      const mode = plan.modes.get(node.nodeId) ?? "fluid";
      const measured =
        mode === "discrete"
          ? regionResult?.nodes.find((entry) => entry.nodeId === node.nodeId)
          : undefined;
      return measured === undefined
        ? { ...node, mode, source: "estimated" }
        : {
            nodeId: measured.nodeId,
            arrivalRatePerSecond: measured.arrivalRatePerSecond,
            resources: measured.resources,
            worstResource: measured.worstResource,
            status: measured.status,
            mode,
            source: "measured",
          };
    });

    const classMetrics: HybridClassMetrics[] = input.requestClasses.map(
      (requestClass, classIndex) => {
        const perFrame = frames.map((frame) => frame.classes[classIndex]);
        const requests = perFrame.reduce((sum, entry) => sum + (entry?.requests ?? 0), 0);
        const completed = perFrame.reduce((sum, entry) => sum + (entry?.completed ?? 0), 0);
        return {
          requestClassId: requestClass.id,
          arrivalRatePerSecond: requests / this.seconds,
          requests,
          completed,
          rejected: requests - completed,
          meanLatencyMs: weightedMean(
            perFrame.map((entry) => ({
              value: entry?.meanLatencyMs ?? 0,
              weight: entry?.completed ?? 0,
            })),
          ),
        };
      },
    );

    const bottleneck: BottleneckReport | null = detectBottleneck(nodeMetrics);
    return {
      engine: HYBRID_ENGINE_INFO,
      kind: "hybrid",
      seed: input.seed,
      operatingRatePerSecond: analysis.operatingRatePerSecond,
      plan,
      nodes: nodeMetrics,
      classes: classMetrics,
      frames,
      region: regionResult,
      bottleneck,
    };
  }
}

/** Runs the whole simulation: a session taken to the end. */
export function runHybridSimulation(
  input: SimulationInput,
  options: HybridOptions = {},
): HybridResult {
  return new HybridSession(input, options).finish();
}
