import { analyzeArchitecture, type AnalyticalResult } from "@scalelab/analytical-engine";
import {
  createDiscreteEventSession,
  type DiscreteEventResult,
  type DiscreteEventSnapshot,
  type SimulationOptions,
} from "@scalelab/des-engine";
import {
  InterventionLog,
  ValidationError,
  applyArchitectureChanges,
  calculateCpuCapacity,
  detectBottleneck,
  validateInterventions,
  type Intervention,
  type BottleneckReport,
  type EngineInfo,
  type EngineResult,
  type NodeMetrics,
  type RequestTrace,
  type SimulationInput,
  type SyntheticLogEntry,
  shiftTrace,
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
  version: "0.2.1",
  modelVersions: {
    trafficBatches: "1",
    fluid: "1",
    modePlanner: "1",
    boundaryCoupling: "2",
  },
};

export interface HybridOptions {
  /** Length of a time step, in milliseconds. Default: a tenth of the run, at most 100 ms. */
  readonly stepMs?: number;
  /** Utilization from which a node is simulated request by request. */
  readonly busyThreshold?: number;
  /** Options of the discrete region (service times, limits, failures). */
  readonly des?: Omit<SimulationOptions, "arrivalSchedule" | "interventions">;
  /** Interventions of the run: with the seed, they describe it completely. */
  readonly interventions?: InterventionLog;
}

/** Traces and log lines, on the time of the run. */
export interface HybridTelemetry {
  readonly traces: readonly RequestTrace[];
  readonly logs: readonly SyntheticLogEntry[];
}

const EMPTY_TELEMETRY: HybridTelemetry = { traces: [], logs: [] };

/** Ids of the traces and lines of each stretch of the region start this far apart. */
const TRACE_ID_STRIDE = 10_000_000;

/** What one node did in a step, and where the figure comes from. */
export interface HybridNodeFrame {
  readonly nodeId: string;
  readonly mode: SimulationMode;
  /** Calls that reached the node in the step. Counted in discrete mode, expected in fluid mode. */
  readonly arrivals: number;
  readonly utilization: number;
  /** Calls the node turned away in the step. */
  readonly rejections: number;
  /**
   * Calls waiting for a slot or a connection at the end of the step: counted in discrete mode,
   * and in fluid mode an expected value (Little's law on the mean wait of the model).
   */
  readonly queued: number;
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
  /** The result of the discrete region (its last stretch), or null when every node was fluid. */
  readonly region: DiscreteEventResult | null;
  /** The result of each stretch of the discrete region: a replan that restarts it starts another. */
  readonly regionSegments: readonly DiscreteEventResult[];
  /** What the planner did at each intervention. */
  readonly replans: readonly ReplanEvent[];
  /** The interventions the run had, which with the seed describe it. */
  readonly interventions: readonly Intervention[];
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

/**
 * Whether a region can be moved to another without restarting: it keeps its classes in their order
 * (it may gain some at the end), and every node that was there is of the same kind, or was a delay
 * that became a node of its own.
 */
function regionsAreCompatible(before: SimulationInput, after: SimulationInput): boolean {
  // The classes the region had stay where they were; others may come after.
  if (
    after.requestClasses.length < before.requestClasses.length ||
    before.requestClasses.some(
      (requestClass, index) => requestClass.id !== after.requestClasses[index]?.id,
    )
  ) {
    return false;
  }
  // A node keeps its kind, except a delay (a load balancer in the region) that became a node.
  const kinds = new Map(before.nodes.map((node) => [node.id, node.kind] as const));
  return after.nodes.every((node) => {
    const was = kinds.get(node.id) ?? node.kind;
    return was === node.kind || was === "load-balancer";
  });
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

/** What the planner did when something changed during the run. */
export interface ReplanEvent {
  /** Virtual time at which the change took effect (the start of a step). */
  readonly atMs: number;
  /** The interventions that caused it. */
  readonly interventionIds: readonly string[];
  /** Nodes whose mode changed, with the mode they had and the one they have now. */
  readonly changes: readonly {
    readonly nodeId: string;
    readonly from: SimulationMode;
    readonly to: SimulationMode;
  }[];
  /** Whether the discrete region was started again (its queues begin empty). */
  readonly restartedRegion: boolean;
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
  /** The counters of the discrete region (cumulative since it last started), or null. */
  readonly region: DiscreteEventSnapshot | null;
  /** The last step run, or null before the first. */
  readonly lastFrame: HybridFrame | null;
  /** Every replan so far. */
  readonly replans: readonly ReplanEvent[];
  /** Nodes that are down now. */
  readonly downNodes: readonly string[];
}

/**
 * A hybrid run that goes one step at a time, so it can be looked at (a snapshot) and changed
 * (interventions) between steps. Runs with the nodes that are far from saturation as a flow and
 * the busy ones, and their neighbors, request by request (ADR 0012). In each step the discrete
 * region runs up to the end of the step and the fluid part is evaluated at the average rate of
 * the step; what the region lost and how long it took is combined with the fluid part of each
 * class.
 *
 * A run is its seed plus the log of interventions. They take effect at the start of the first
 * step that begins at or after their time, and the modes are planned again then: a failure or a
 * recovery acts on the region as it is, while a change of replicas changes the architecture, so
 * the region starts again from the new plan (its queues begin empty; what was in the system
 * finishes first).
 */
export class HybridSession {
  private readonly stepMs: number;
  private readonly batches: ReturnType<typeof createTrafficBatches>;
  private readonly seconds: number;
  private readonly frames: HybridFrame[] = [];
  private readonly lastRegionLatency = new Map<string, number>();
  private readonly regionResults: DiscreteEventResult[] = [];
  private readonly replans: ReplanEvent[] = [];
  private readonly downNodes = new Set<string>();
  private log: InterventionLog;
  private appliedUpToMs = -1;

  private input: SimulationInput;
  private plan!: ModePlan;
  private analysis!: AnalyticalResult;
  private region!: Region;
  private view!: SimulationInput;
  private fluidNodeIds!: ReadonlySet<string>;
  private session: ReturnType<typeof createDiscreteEventSession> | null = null;
  private regionClassIds: readonly string[] = [];
  private segmentStartMs = 0;
  private segmentIndex = 0;
  private hasPlan = false;
  private seenTraceIds = new Set<number>();
  private lastLogId = -1;
  private staged: HybridTelemetry = { traces: [], logs: [] };
  private fullCache = new Map<string, AnalyticalResult>();
  private viewCache = new Map<string, AnalyticalResult>();
  /** Caches added during the run that are still filling, with when they began and how long it takes. */
  private readonly fillingCaches = new Map<string, { startMs: number; warmUpMs: number }>();
  private previous: DiscreteEventSnapshot | null = null;

  constructor(
    private readonly baseInput: SimulationInput,
    private readonly options: HybridOptions = {},
  ) {
    this.stepMs = options.stepMs ?? defaultStepMs(baseInput);
    this.batches = createTrafficBatches(baseInput, this.stepMs);
    this.seconds = baseInput.workload.durationMs / MILLISECONDS_PER_SECOND;
    this.log = options.interventions ?? InterventionLog.empty;
    const issues = validateInterventions(baseInput, this.log);
    if (issues.length > 0) {
      throw new ValidationError("The interventions are inconsistent with the architecture", issues);
    }
    this.input = baseInput;
    this.configure(0);
  }

  get isDone(): boolean {
    return this.frames.length >= this.batches.length;
  }

  /** Virtual time the run has reached: the end of the last step. */
  get timeMs(): number {
    return this.frames.at(-1)?.endMs ?? 0;
  }

  /**
   * Adds an intervention to the log. It takes effect at the start of the next step that begins at
   * or after its time; one that is already in the past takes effect at the next step.
   */
  intervene(intervention: Intervention): void {
    // One that is already in the past takes effect at the next step, and the log says so.
    const effective =
      intervention.atVirtualTimeMs <= this.appliedUpToMs
        ? { ...intervention, atVirtualTimeMs: this.timeMs }
        : intervention;
    const next = this.log.append(effective);
    const issues = validateInterventions(this.baseInput, next);
    if (issues.length > 0) {
      throw new ValidationError("The intervention is inconsistent with the architecture", issues);
    }
    this.log = next;
  }

  /** The log of interventions of the run so far. */
  get interventions(): InterventionLog {
    return this.log;
  }

  /** Runs the next step. Returns it, or null when the run is over. */
  step(): HybridFrame | null {
    const batch = this.batches[this.frames.length];
    if (batch === undefined) {
      return null;
    }
    this.applyDueInterventions(batch.startMs);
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
      classes: this.baseInput.requestClasses.map((requestClass, index) => {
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
      replans: [...this.replans],
      downNodes: [...this.downNodes].sort(),
    };
  }

  /**
   * Discrete events processed so far by the discrete region, across its stretches (a replan
   * starts a new one). Zero while every node is fluid. A measure of the work, for diagnostics.
   */
  get eventsProcessed(): number {
    return (
      this.regionResults.reduce((sum, result) => sum + result.eventsProcessed, 0) +
      (this.session?.snapshot().eventsProcessed ?? 0)
    );
  }

  /**
   * The sampled traces and the synthetic log lines the discrete region wrote since the last call,
   * on the time of the run. The region only exists for the nodes in discrete mode: a run that is
   * all fluid has none. Ask for them after each step so that none is lost to the buffers.
   */
  drainTelemetry(): HybridTelemetry {
    const staged = this.staged;
    this.staged = { traces: [], logs: [] };
    const live = this.session === null ? EMPTY_TELEMETRY : this.collect(this.session.snapshot());
    return { traces: [...staged.traces, ...live.traces], logs: [...staged.logs, ...live.logs] };
  }

  private stage(telemetry: HybridTelemetry): void {
    this.staged = {
      traces: [...this.staged.traces, ...telemetry.traces],
      logs: [...this.staged.logs, ...telemetry.logs],
    };
  }

  /** What the region of this stretch wrote that was not collected yet, shifted to the run's time. */
  private collect(snapshot: DiscreteEventSnapshot): HybridTelemetry {
    const traces = snapshot.traces
      .filter((trace) => !this.seenTraceIds.has(trace.traceId))
      .map((trace) => {
        this.seenTraceIds.add(trace.traceId);
        return shiftTrace(trace, this.segmentStartMs, this.segmentIndex * TRACE_ID_STRIDE);
      });
    const logs = snapshot.logs
      .filter((line) => line.id > this.lastLogId)
      .map((line) => ({
        ...line,
        id: line.id + this.segmentIndex * TRACE_ID_STRIDE,
        atMs: line.atMs + this.segmentStartMs,
      }));
    const newest = snapshot.logs.at(-1);
    if (newest !== undefined) {
      this.lastLogId = newest.id;
    }
    return { traces, logs };
  }

  /** Runs what is left and returns the result of the whole run. */
  finish(): HybridResult {
    while (this.step() !== null) {
      // Each step is run by `step`.
    }
    this.closeRegion();
    return this.buildResult();
  }

  /** Plans the modes for the architecture as it is at `startMs`, and starts the region for it. */
  private configure(startMs: number): void {
    this.derive();
    this.startRegion(startMs);
  }

  /**
   * Plans the modes for the architecture as it is and cuts it into fluid part and region. The
   * nodes that were being simulated request by request stay so (see `planModes`).
   */
  private derive(): void {
    const { input } = this;
    const kept = new Map(
      [...(this.hasPlan ? this.plan.reasons : [])].filter(
        ([nodeId]) => this.plan.modes.get(nodeId) === "discrete",
      ),
    );
    this.hasPlan = true;
    this.plan = planModes(input, this.options.busyThreshold, kept);
    this.analysis = analyzeArchitecture(input);
    this.region = buildRegion(input, this.plan, this.analysis, this.regionClassIds);
    this.view = fluidView(input, this.region);
    this.fluidNodeIds = new Set(
      input.nodes.filter((node) => this.plan.modes.get(node.id) === "fluid").map((node) => node.id),
    );
    this.fullCache = new Map();
    this.viewCache = new Map();
  }

  /** Starts a discrete region (a new session) for the plan that was derived, from `startMs`. */
  private startRegion(startMs: number): void {
    this.segmentStartMs = startMs;
    this.segmentIndex += 1;
    this.seenTraceIds = new Set();
    this.lastLogId = -1;
    const hasRegion = this.region.splits.some((split) => split.firstDiscreteStep !== null);
    this.session = hasRegion
      ? createDiscreteEventSession(this.region.input, {
          ...this.options.des,
          arrivalSchedule: this.regionArrivals(startMs),
        })
      : null;
    this.regionClassIds = this.region.input.requestClasses.map((requestClass) => requestClass.id);
    this.previous = this.session?.snapshot() ?? null;
    for (const nodeId of this.downNodes) {
      if (this.plan.modes.get(nodeId) === "discrete") {
        this.session?.failNode(nodeId);
      }
    }
  }

  /** The arrivals of the region from `startMs` on, with time counted from the start of the stretch. */
  private regionArrivals(startMs: number) {
    return createRegionArrivals(this.input, this.region, this.options.des?.maxArrivalsPerClass).map(
      (entry) => ({
        classIndex: entry.classIndex,
        timesMs: entry.timesMs
          .filter((time) => time >= startMs)
          .map((time) => time - this.segmentStartMs),
      }),
    );
  }

  /** Lets the requests in the region finish and keeps its result. */
  private closeRegion(): void {
    if (this.session === null) {
      return;
    }
    this.session.closeArrivals();
    this.session.advanceTo(Number.POSITIVE_INFINITY);
    this.stage(this.collect(this.session.snapshot()));
    this.regionResults.push(this.session.finish());
    this.session = null;
  }

  private applyDueInterventions(startMs: number): void {
    const due = this.log.between(this.appliedUpToMs, startMs);
    this.appliedUpToMs = startMs;
    if (due.length === 0) {
      return;
    }
    let scaled = false;
    for (const entry of due) {
      if (entry.action.kind === "fail-node") {
        this.downNodes.add(entry.action.nodeId);
        this.session?.failNode(entry.action.nodeId);
      } else if (entry.action.kind === "recover-node") {
        this.downNodes.delete(entry.action.nodeId);
        this.session?.recoverNode(entry.action.nodeId);
      } else {
        scaled = true;
      }
    }
    // The modes are planned again for the architecture as it is now.
    const before = this.plan;
    const nextInput = applyArchitectureChanges(this.baseInput, this.log, startMs);
    if (!scaled && nextInput === this.input) {
      this.replans.push({
        atMs: startMs,
        interventionIds: due.map((entry) => entry.id),
        changes: [],
        restartedRegion: false,
      });
      return;
    }
    const previousInput = this.input;
    this.input = nextInput;
    const restarted = this.changeRegion(startMs, previousInput);
    for (const entry of due) {
      if (entry.action.kind === "add-cache") {
        const cacheId = entry.action.nodeId;
        const warmUpSeconds =
          this.analysis.caches.find((cache) => cache.nodeId === cacheId)?.warmUpSeconds ?? 0;
        this.fillingCaches.set(cacheId, { startMs, warmUpMs: warmUpSeconds * 1000 });
      }
    }
    this.replans.push({
      atMs: startMs,
      interventionIds: due.map((entry) => entry.id),
      changes: this.input.nodes.flatMap((node) => {
        const from = before.modes.get(node.id) ?? "fluid";
        const to = this.plan.modes.get(node.id) ?? "fluid";
        return from === to ? [] : [{ nodeId: node.id, from, to }];
      }),
      restartedRegion: restarted,
    });
  }

  /**
   * Moves the discrete region to the architecture after an intervention. When the region keeps its
   * classes and its nodes keep their kind (nodes were added, replicas changed, the paths of the
   * classes gained a step) the same session goes on: its queues, calls in progress, caches,
   * deadlines, clock, random streams and pending events stay, and only what arrives next changes.
   * Otherwise (a node starts being simulated one by one, or a class starts to reach the region)
   * the old region ends its work and a new one starts. Returns whether it restarted.
   */
  private changeRegion(startMs: number, previousInput: SimulationInput): boolean {
    const before = this.region.input;
    const modesBefore = this.plan.modes;
    this.derive();
    const hasRegion = this.region.splits.some((split) => split.firstDiscreteStep !== null);
    const session = this.session;
    if (session !== null && hasRegion && regionsAreCompatible(before, this.region.input)) {
      session.reconfigure(this.region.input);
      session.replaceArrivals(this.regionArrivals(startMs), startMs - this.segmentStartMs);
      this.regionClassIds = this.region.input.requestClasses.map((requestClass) => requestClass.id);
      // The nodes that were a flow and are now simulated one by one begin with the work that the
      // flow said they had waiting, and with the failure they were in.
      for (const node of this.input.nodes) {
        if (
          this.plan.modes.get(node.id) === "discrete" &&
          modesBefore.get(node.id) !== "discrete"
        ) {
          this.seedPromotedNode(session, node.id, previousInput);
          if (this.downNodes.has(node.id)) {
            session.failNode(node.id);
          }
        }
      }
      return false;
    }
    this.closeRegion();
    this.startRegion(startMs);
    return true;
  }

  /**
   * The work a node had waiting as a flow, handed to the node as it begins to be simulated one by
   * one. The last step says how busy the node was and how long its queue was (an expected number,
   * by Little's law); those calls, and the ones in service, are taken as `calls` that each need the
   * mean time the classes ask of the node. The cores they stand for are held for the time that
   * work would take (see `Simulation.seedBacklog`): work is conserved, and it is spread over the
   * cores evenly, which is an approximation. Deterministic: nothing is drawn.
   */
  private seedPromotedNode(
    session: NonNullable<HybridSession["session"]>,
    nodeId: string,
    before: SimulationInput,
  ): void {
    const frame = this.frames.at(-1)?.nodes.find((entry) => entry.nodeId === nodeId);
    // How busy it was is a share of the cores it had then, which an intervention may have changed.
    const node = before.nodes.find((entry) => entry.id === nodeId);
    const cores = node === undefined ? null : calculateCpuCapacity(node);
    if (frame === undefined || node === undefined || cores?.kind !== "bounded") {
      return;
    }
    const steps = this.input.requestClasses.flatMap((requestClass) =>
      requestClass.steps.filter((step) => step.nodeId === nodeId),
    );
    if (steps.length === 0) {
      return;
    }
    const serviceMs = steps.reduce((sum, step) => sum + step.cpuTimeMs, 0) / steps.length;
    const inService = Math.min(1, Math.max(0, frame.utilization)) * cores.value;
    const calls = inService + Math.max(0, frame.queued);
    if (calls >= 0.5 && serviceMs > 0) {
      session.seedBacklog(nodeId, { calls, serviceMs });
    }
  }

  private analyze(
    cache: Map<string, AnalyticalResult>,
    source: SimulationInput,
    rate: number,
    stepInput: SimulationInput,
    batch: TrafficBatch,
  ): AnalyticalResult {
    const { input: filled, signature } = this.withFillingCaches(source, batch);
    const key = `${String(rate)}|${signature}`;
    const cached = cache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const result = analyzeArchitecture({ ...filled, workload: stepInput.workload });
    cache.set(key, result);
    return result;
  }

  /**
   * The architecture as the fluid model should see it during this step: a cache added during the
   * run starts empty and fills over its warm-up time, so until then it can use only the share of
   * its memory that has filled (linearly, in steps of 5%). A cache that has filled is forgotten.
   * Caches simulated one by one in the discrete region start empty by themselves.
   */
  private withFillingCaches(
    source: SimulationInput,
    batch: TrafficBatch,
  ): { input: SimulationInput; signature: string } {
    if (this.fillingCaches.size === 0) {
      return { input: source, signature: "" };
    }
    const middleMs = (batch.startMs + batch.endMs) / 2;
    const shares = new Map<string, number>();
    for (const [nodeId, filling] of [...this.fillingCaches]) {
      const filled = filling.warmUpMs > 0 ? (middleMs - filling.startMs) / filling.warmUpMs : 1;
      if (filled >= 1) {
        this.fillingCaches.delete(nodeId);
      } else {
        shares.set(nodeId, Math.max(0.05, Math.round(Math.max(0, filled) * 20) / 20));
      }
    }
    if (shares.size === 0) {
      return { input: source, signature: "" };
    }
    return {
      signature: [...shares].map(([nodeId, share]) => `${nodeId}:${String(share)}`).join(","),
      input: {
        ...source,
        nodes: source.nodes.map((node) => {
          const share = node.kind === "cache" ? shares.get(node.id) : undefined;
          return node.kind === "cache" && share !== undefined
            ? { ...node, memoryBytes: Math.max(node.itemSizeBytes, node.memoryBytes * share) }
            : node;
        }),
      },
    };
  }

  private runStep(batch: TrafficBatch): HybridFrame {
    const { input, region } = this;
    const stepInput = inputForStep(input, batch);
    const rate =
      stepInput.workload.profile.kind === "constant"
        ? stepInput.workload.profile.requestsPerSecond
        : 0;
    const full = this.analyze(this.fullCache, input, rate, stepInput, batch);
    const seen = this.analyze(this.viewCache, this.view, rate, stepInput, batch);
    const fluidFrame = fluidFrameOf(input, batch, full);
    const viewFrame = fluidFrameOf(this.view, batch, seen);

    this.session?.advanceTo(batch.endMs - this.segmentStartMs);
    const next = this.session?.snapshot() ?? null;
    const delta = next !== null && this.previous !== null ? difference(next, this.previous) : null;
    this.previous = next;

    const nodes: HybridNodeFrame[] = input.nodes.map((node) => {
      const fluid = fluidFrame.nodes.find((entry) => entry.nodeId === node.id);
      if (this.fluidNodeIds.has(node.id) || delta === null) {
        const down = this.downNodes.has(node.id);
        return {
          nodeId: node.id,
          mode: "fluid",
          arrivals: fluid?.arrivals ?? 0,
          utilization:
            down || !Number.isFinite(fluid?.utilization ?? 0) ? 0 : (fluid?.utilization ?? 0),
          rejections: down
            ? (fluid?.arrivals ?? 0)
            : (fluid?.arrivals ?? 0) * (fluid?.rejectionProbability ?? 0),
          queued:
            down || fluid === undefined || !Number.isFinite(fluid.slotWaitMs)
              ? 0
              : (fluid.arrivalRatePerSecond * fluid.slotWaitMs) / 1000,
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
        queued: next?.nodes.find((entry) => entry.nodeId === node.id)?.queued ?? 0,
      };
    });

    const classes: HybridClassFrame[] = input.requestClasses.map((requestClass, classIndex) => {
      const fluidPart = viewFrame.classes[classIndex];
      const split: ClassSplit | undefined = region.splits[classIndex];
      const requests = fluidPart?.requests ?? 0;
      const regional = delta?.classes[this.regionClassIds.indexOf(requestClass.id)];
      const entry = split?.entryProbability ?? 0;
      // Requests that queued up in earlier steps can time out in this one, so the region may lose
      // more than arrived in the step: at most, the step's share that entered it is all lost.
      const lossRate =
        regional === undefined || regional.arrived === 0
          ? 0
          : Math.min(1, regional.lost / regional.arrived);
      if (regional !== undefined && regional.completed > 0) {
        this.lastRegionLatency.set(requestClass.id, regional.latencySumMs / regional.completed);
      }
      const regionLatency = this.lastRegionLatency.get(requestClass.id) ?? 0;
      // A request that crosses a fluid node that is down is lost: nothing answers there.
      const isDownFluid = (nodeId: string): boolean =>
        this.fluidNodeIds.has(nodeId) && this.downNodes.has(nodeId);
      const crossesDownNode =
        this.downNodes.size > 0 &&
        (requestClass.steps.some((step) => isDownFluid(step.nodeId)) ||
          (split?.tree ?? []).some((hop) => hop.loadBalancerIds.some(isDownFluid)));
      // A class that the region runs from its first step has no fluid part: its first step is only
      // there to give the class a path in the fluid view, so what the view says about it is unused.
      const entirelyInRegion = (split?.regionSteps.length ?? 0) === requestClass.steps.length;
      const fluidLatencyMs = entirelyInRegion ? 0 : (fluidPart?.meanLatencyMs ?? 0);
      const fluidSurvival =
        entirelyInRegion || requests === 0 ? 1 : (fluidPart?.completed ?? 0) / requests;
      const survival = crossesDownNode ? 0 : fluidSurvival;
      const completed = requests * survival * (1 - entry * lossRate);
      return {
        requestClassId: requestClass.id,
        requests,
        completed,
        rejected: requests - completed,
        meanLatencyMs:
          fluidLatencyMs + (split?.firstDiscreteStep === null ? 0 : entry * regionLatency),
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

  private buildResult(): HybridResult {
    const { plan, analysis, frames } = this;
    const input = this.baseInput;
    const regionResult = this.regionResults.at(-1) ?? null;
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
      regionSegments: this.regionResults,
      replans: this.replans,
      interventions: this.log.entries,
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
