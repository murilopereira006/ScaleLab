import {
  ExecutionError,
  ValidationError,
  InterventionLog,
  FixedBucketHistogram,
  RandomStreams,
  LogBuffer,
  TraceBuffer,
  TraceDraft,
  assertValidTraceSampling,
  sampleThinkTimeMs,
  traceWeight,
  type LogLevel,
  type LogOptions,
  type SpanOutcome,
  type TraceSampling,
  type RandomStream,
  applyArchitectureChanges,
  assertNever,
  boundedCapacity,
  calculateConcurrencySlots,
  calculateCpuCapacity,
  calculateWaitingRoom,
  calculateHostMemoryDemand,
  calculateMemoryCapacity,
  createResourceUsage,
  type SimulationNode,
  detectBottleneck,
  summarizeNodeStatus,
  type EdgeConnection,
  type ResourceUsage,
  type SimulationInput,
} from "@scalelab/simulation-core";
import { VirtualClock } from "../clock/virtual-clock";
import type {
  CallId,
  RequestId,
  RetryDueEvent,
  SimulationEvent,
} from "../events/simulation-events";
import { LatencyHistogram } from "../metrics/latency-histogram";
import {
  buildSimulationModel,
  type ClassModel,
  type SimulationModel,
} from "../model/simulation-model";
import { MessageChannel, type MessageRecord } from "../runtime/message-channel";
import type { CallRecord, RequestRecord } from "../runtime/records";
import { ProcessorSharingPool } from "../host/processor-sharing-pool";
import type { HostRuntime } from "../runtime/host-runtime";
import { createNodeRuntime, replicaView, type NodeRuntime } from "../runtime/node-runtime";
import {
  createReplicaSelector,
  isModeledStrategy,
  type ReplicaSelector,
} from "../routing/replica-selector";
import { EventScheduler } from "../scheduler/event-scheduler";
import {
  DEFAULT_SERVICE_TIME_DISTRIBUTION,
  sampleServiceTime,
  type ServiceTimeDistribution,
} from "../service/service-time";
import { createArrivalSources, type ArrivalSource } from "../sources/arrival-sources";
import type {
  DiscreteEventAsyncMetrics,
  DiscreteEventSnapshot,
  DiscreteEventClassMetrics,
  DiscreteEventNodeMetrics,
  DiscreteEventResult,
} from "./discrete-event-result";
import { DES_ENGINE_INFO } from "./engine-info";

const MILLISECONDS_PER_SECOND = 1000;
/** Default room, per database, for calls waiting for a connection. */
export const DEFAULT_CONNECTION_QUEUE_CAPACITY = 10_000;
/** Default number of events between two checks for a cancellation. */
export const DEFAULT_CANCEL_CHECK_INTERVAL_EVENTS = 1000;
/** Default bound on the requests that may be in progress at once. */
export const DEFAULT_MAX_IN_FLIGHT_REQUESTS = 1_000_000;

/** A node that stops working at some moment, and comes back after a while (or never). */
export interface FailureSpec {
  /** A server, or any node. Failing a physical server takes down everything nested in it. */
  readonly nodeId: string;
  /** Fails only this replica of a node balanced replica by replica (counting from 0). */
  readonly replicaIndex?: number;
  readonly atMs: number;
  /** How long the failure lasts, or null when the node never recovers. */
  readonly durationMs: number | null;
}

/** How a load balancer finds out about the state of the replicas behind it. */
export interface HealthCheckOptions {
  /** Time from a replica going down to the balancer taking it out of rotation. */
  readonly detectionMs: number;
  /** Time from a replica coming back to the balancer putting it back in rotation. */
  readonly recoveryMs: number;
}

/**
 * What a queue does when a producer publishes to it while it is full: `reject` turns the publish
 * away (the producer fails), `block` holds the producer, with its slot, until there is room.
 */
export type QueueFullPolicy = "reject" | "block";

/** The arrivals of one request class, given instead of generated from the workload. */
export interface ArrivalScheduleEntry {
  readonly classIndex: number;
  /** Moments of arrival in milliseconds, in ascending order. */
  readonly timesMs: readonly number[];
}

export interface SimulationOptions {
  /** Which requests to trace (a sample, never all at a high rate) and how many traces to keep. */
  readonly traces?: TraceSampling;
  /** Keep a synthetic log of what goes wrong (rejections, timeouts, retries, failures). */
  readonly logs?: LogOptions;
  /**
   * Arrivals decided by the caller, one entry per class. When given, the workload is not used to
   * generate arrivals: this is how a hybrid run feeds the requests of a region into the engine.
   */
  readonly arrivalSchedule?: readonly ArrivalScheduleEntry[];
  readonly queueFullPolicy?: QueueFullPolicy;
  /**
   * Changes made to the run at moments of virtual time. Failures and recoveries are applied; a
   * scaling entry changes the architecture, so it needs a new run (the hybrid engine does that).
   */
  readonly interventions?: InterventionLog;
  /** Health checks of the load balancers. Without them, a balancer keeps sending to a dead replica. */
  readonly healthCheck?: HealthCheckOptions;
  readonly failures?: readonly FailureSpec[];
  readonly serviceTime?: ServiceTimeDistribution;
  /** The run fails once it would process more events than this. */
  readonly maxEvents?: number;
  /** The run fails once this many events happen at the same instant, one after the other. */
  readonly maxEventsAtSameInstant?: number;
  /** The run fails once this many events are waiting to happen. */
  readonly maxPendingEvents?: number;
  /** The run fails once this many requests are in progress at the same time. */
  readonly maxInFlightRequests?: number;
  /**
   * The run stops at this virtual time, leaving the rest undone, and the result says so. By
   * default it runs until every request and job has finished.
   */
  readonly maxSimulatedTimeMs?: number;
  /**
   * Asked every `cancelCheckIntervalEvents` events; when it returns true the run stops, gives
   * back everything it holds and reports what it had done so far. It must not throw.
   */
  readonly shouldCancel?: () => boolean;
  readonly cancelCheckIntervalEvents?: number;
  /**
   * Weight of each replica, by load balancer, for the weighted strategy. A replica without a
   * weight counts as 1.
   */
  readonly replicaWeights?: Readonly<Record<string, readonly number[]>>;
  /** Calls that may wait for a database connection before new ones are rejected. */
  readonly connectionQueueCapacity?: number;
  /** Whether caches begin empty (`cold`, the default) or already holding what they will hold. */
  readonly cacheStart?: "cold" | "warm";
  /** The run fails if one class would have more arrivals than this. */
  readonly maxArrivalsPerClass?: number;
}

/** Why a call ended in error. */
type FailureReason = "rejected" | "timeout" | "expired" | "unavailable";

interface ClassTally {
  readonly buckets: FixedBucketHistogram;
  arrived: number;
  completed: number;
  rejected: number;
  timedOut: number;
  failed: number;
  retries: number;
  readonly latency: LatencyHistogram;
}

/** What a connection has counted so far. */
interface EdgeStat {
  readonly from: string;
  readonly to: string;
  calls: number;
  errors: number;
  latencySumMs: number;
}

/** One run of a model: owns the clock, the queues and everything that changes. */
export class Simulation {
  private readonly clock = new VirtualClock();
  private readonly scheduler: EventScheduler;
  private readonly streams: RandomStreams;
  private readonly serviceTime: ServiceTimeDistribution;
  private readonly sources: ArrivalSource[];
  private readonly warmCaches: boolean;
  private readonly failures: readonly FailureSpec[];
  private readonly interventions: InterventionLog;
  private readonly queueFullPolicy: QueueFullPolicy;
  private readonly healthCheck: HealthCheckOptions | null;
  private readonly replicaWeights: Readonly<Record<string, readonly number[]>>;
  private readonly maxInFlightRequests: number;
  private readonly shouldCancel: () => boolean;
  private readonly cancelCheckIntervalEvents: number;
  private readonly edgeStats = new Map<string, EdgeStat>();
  /** The counters of the connection of each step of each path, found once. */
  private readonly stepEdgeStats = new WeakMap<ClassModel, (EdgeStat | undefined)[]>();
  private readonly traceSampling: TraceSampling | null;
  private readonly traceStream: RandomStream;
  private readonly traceBuffer: TraceBuffer | null;
  private nextTraceId = 0;
  private readonly logBuffer: LogBuffer | null;
  private readonly warmupMs: number;
  private readonly userStream: RandomStream;
  private readonly discardedTally: ClassTally = {
    arrived: 0,
    completed: 0,
    rejected: 0,
    timedOut: 0,
    failed: 0,
    retries: 0,
    latency: new LatencyHistogram(),
    buckets: new FixedBucketHistogram(),
  };
  /** Counters of the nodes at the end of the warm-up, taken out of what the result reports. */
  private readonly warmupBaseline = new Map<string, { arrivals: number; rejections: number }>();
  private cancelled = false;
  private tearingDown = false;
  private readonly maxSimulatedTimeMs: number;
  private readonly connectionQueueCapacity: number;
  private readonly pools = new Map<string, ProcessorSharingPool>();
  /** Replicas of the nodes that are balanced replica by replica (the first is also in `runtimes`). */
  private readonly replicaGroups = new Map<string, NodeRuntime[]>();
  private readonly selectors = new Map<string, ReplicaSelector>();
  private readonly edgeWeights = new Map<string, readonly number[]>();
  /** The balancer whose settings (health check) apply to the replicas of a node. */
  private readonly groupBalancers = new Map<string, SimulationNode & { kind: "load-balancer" }>();
  private readonly channels = new Map<string, MessageChannel>();
  private nextMessageKey = 0;
  private readonly hosts = new Map<string, HostRuntime>();
  private readonly runtimes = new Map<string, NodeRuntime>();
  private readonly requests = new Map<RequestId, RequestRecord>();
  private readonly calls = new Map<CallId, CallRecord>();
  private readonly tallies: ClassTally[];
  private nextRequestId = 0;
  private nextCallId = 0;

  /** The paths of the classes, one version for each time the architecture changed. */
  private readonly generations: SimulationModel[] = [];

  constructor(
    private model: SimulationModel,
    options: SimulationOptions = {},
  ) {
    this.generations.push(model);
    this.warmCaches = options.cacheStart === "warm";
    this.warmupMs = model.input.warmupMs ?? 0;
    this.failures = options.failures ?? [];
    this.interventions = options.interventions ?? InterventionLog.empty;
    this.queueFullPolicy = options.queueFullPolicy ?? "reject";
    this.healthCheck = options.healthCheck ?? null;
    this.replicaWeights = options.replicaWeights ?? {};
    this.maxInFlightRequests = options.maxInFlightRequests ?? DEFAULT_MAX_IN_FLIGHT_REQUESTS;
    this.maxSimulatedTimeMs = options.maxSimulatedTimeMs ?? Number.POSITIVE_INFINITY;
    this.shouldCancel = options.shouldCancel ?? (() => false);
    this.cancelCheckIntervalEvents = Math.max(
      1,
      Math.floor(options.cancelCheckIntervalEvents ?? DEFAULT_CANCEL_CHECK_INTERVAL_EVENTS),
    );
    this.streams = new RandomStreams(model.input.seed);
    this.userStream = this.streams.stream("users");
    this.traceStream = this.streams.stream("traces");
    this.traceSampling = options.traces ?? null;
    if (this.traceSampling !== null) {
      assertValidTraceSampling(this.traceSampling);
    }
    this.logBuffer =
      options.logs === undefined
        ? null
        : new LogBuffer(options.logs.capacity, options.logs.maxPerCodePerSecond);
    this.traceBuffer =
      this.traceSampling === null ? null : new TraceBuffer(this.traceSampling.capacity);
    this.serviceTime = options.serviceTime ?? DEFAULT_SERVICE_TIME_DISTRIBUTION;
    this.scheduler = new EventScheduler(
      options.maxEvents === undefined
        ? { clock: this.clock }
        : { clock: this.clock, maxEvents: options.maxEvents },
    );
    this.connectionQueueCapacity =
      options.connectionQueueCapacity ?? DEFAULT_CONNECTION_QUEUE_CAPACITY;
    for (const node of model.input.nodes) {
      const cores = calculateCpuCapacity(node);
      if (node.kind === "physical-server" && cores?.kind === "bounded") {
        this.hosts.set(node.id, this.createHost(node, cores.value));
      }
    }
    for (const node of model.input.nodes) {
      const runtime = createNodeRuntime(
        node,
        this.clock,
        this.streams,
        this.hosts,
        this.warmCaches,
        this.connectionQueueCapacity,
      );
      if (node.kind === "sql-database" && runtime.host === null) {
        runtime.disk = this.createPool(`node:${node.id}:disk`, 1);
      }
      this.runtimes.set(node.id, runtime);
    }
    this.splitBalancedNodes();
    for (const failure of this.failures) {
      const group = this.replicaGroups.get(failure.nodeId);
      if (
        failure.replicaIndex !== undefined &&
        (group === undefined || failure.replicaIndex >= group.length)
      ) {
        throw new ValidationError("A replica failure needs a replica of a balanced node", [
          {
            code: "UNKNOWN_FAILURE_REPLICA",
            message: `Node "${failure.nodeId}" has no balanced replica ${String(failure.replicaIndex)}.`,
            path: ["failures"],
            params: { node: failure.nodeId },
          },
        ]);
      }
    }
    this.tallies = model.classes.map(() => ({
      arrived: 0,
      completed: 0,
      rejected: 0,
      timedOut: 0,
      failed: 0,
      retries: 0,
      latency: new LatencyHistogram(),
      buckets: new FixedBucketHistogram(),
    }));
    this.sources =
      options.arrivalSchedule === undefined
        ? model.input.population === undefined
          ? createArrivalSources(model, this.streams, options.maxArrivalsPerClass)
          : []
        : options.arrivalSchedule.map((entry) => ({
            classIndex: entry.classIndex,
            timesMs: entry.timesMs,
            cursor: 0,
          }));
  }

  /** Runs until every request has finished and reports what happened. */
  run(): DiscreteEventResult {
    this.begin();
    this.runEvents(Number.POSITIVE_INFINITY);
    return this.buildResult();
  }

  private started = false;
  /** Counts the times the arrivals were replaced; an arrival of an older set is ignored. */
  private arrivalEpoch = 0;
  /** When the figures reported begin to count: the end of the warm-up, or the start. */
  private measuredFromMs = 0;
  private arrivalsClosed = false;

  /** Schedules the first arrival of every source and the failures. Does nothing the second time. */
  begin(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    this.sources.forEach((source, sourceIndex) => {
      const first = source.timesMs[0];
      if (first !== undefined) {
        this.scheduler.scheduleAt(first, {
          type: "request-arrival",
          sourceIndex,
          epoch: this.arrivalEpoch,
        });
      }
    });
    const population = this.model.input.population;
    for (let userId = 0; population !== undefined && userId < population.users; userId += 1) {
      // The users do not all start together: each begins after a think time.
      this.scheduler.scheduleAfter(sampleThinkTimeMs(population.thinkTimeMs, this.userStream), {
        type: "user-ready",
        userId,
      });
    }
    for (const entry of this.interventions.entries) {
      if (entry.action.kind === "scale-node-replicas" || entry.action.kind === "add-cache") {
        this.scheduler.scheduleAt(entry.atVirtualTimeMs, {
          type: "reconfigure",
          interventionId: entry.id,
        });
      } else if (entry.action.kind === "fail-node") {
        this.scheduler.scheduleAt(entry.atVirtualTimeMs, {
          type: "node-failure",
          nodeId: entry.action.nodeId,
        });
      } else {
        this.scheduler.scheduleAt(entry.atVirtualTimeMs, {
          type: "node-recovery",
          nodeId: entry.action.nodeId,
        });
      }
    }
    if (this.warmupMs > 0) {
      this.scheduler.scheduleAt(this.warmupMs, { type: "warmup-end" });
    }
    for (const failure of this.failures) {
      const replica =
        failure.replicaIndex === undefined ? {} : { replicaIndex: failure.replicaIndex };
      this.scheduler.scheduleAt(failure.atMs, {
        type: "node-failure",
        nodeId: failure.nodeId,
        ...replica,
      });
      if (failure.durationMs !== null) {
        this.scheduler.scheduleAt(failure.atMs + failure.durationMs, {
          type: "node-recovery",
          nodeId: failure.nodeId,
          ...replica,
        });
      }
    }
  }

  /**
   * The architecture the interventions of the log have made by now: the one the run began with,
   * with the scaling and the caches the log says up to this moment.
   */
  private onReconfigure(): void {
    const first = this.generations[0];
    if (first !== undefined) {
      this.reconfigure(applyArchitectureChanges(first.input, this.interventions, this.clock.now()));
    }
  }

  /**
   * Changes the architecture of the run while it goes on, without restarting it: queues, calls in
   * progress, caches, deadlines, the clock, the random streams and the pending events all stay.
   *
   * - A node with more replicas gets more cores, slots and waiting room (or more replicas, when it
   *   is balanced replica by replica); the new capacity is used at once by what is waiting.
   * - A node with fewer has its capacity cut as calls give it back; a replica taken away serves
   *   what it holds and receives nothing new.
   * - A cache that was added is a new node and starts empty. The paths of the classes it is in
   *   are a new version: requests that arrive from now on use it, and those already in the
   *   system finish on the path they began with.
   *
   * The classes must be the same (same ids, same order); nothing is removed.
   */
  reconfigure(input: SimulationInput): void {
    const next = buildSimulationModel(input);
    const current = this.model;
    // Classes can be added, at the end; the ones that are there stay as they are.
    const keepsClasses =
      next.classes.length >= current.classes.length &&
      current.classes.every((requestClass, index) => requestClass.id === next.classes[index]?.id);
    if (!keepsClasses) {
      throw new ExecutionError(
        "RECONFIGURE_CHANGES_CLASSES",
        "A run can change its architecture and add request classes at the end, not remove or reorder them.",
      );
    }
    for (let added = current.classes.length; added < next.classes.length; added += 1) {
      this.tallies.push({
        arrived: 0,
        completed: 0,
        rejected: 0,
        timedOut: 0,
        failed: 0,
        retries: 0,
        latency: new LatencyHistogram(),
        buckets: new FixedBucketHistogram(),
      });
    }
    const promoted = new Set<string>();
    for (const node of next.input.nodes) {
      const runtime = this.runtimes.get(node.id);
      if (runtime === undefined) {
        this.addNode(node);
      } else if (runtime.node.kind === "load-balancer" && node.kind !== "load-balancer") {
        // A component that was a delay in this run becomes a component of its own, and is empty.
        this.promoteNode(node);
        promoted.add(node.id);
      } else if (runtime.node.kind !== node.kind) {
        throw new ExecutionError(
          "RECONFIGURE_CHANGES_KIND",
          `The component "${node.id}" cannot change from ${runtime.node.kind} to ${node.kind}.`,
        );
      } else if (runtime.node !== node) {
        this.changeNode(runtime, node);
      }
    }
    const pathsChanged = next.classes.some(
      (requestClass, index) => !samePath(requestClass, current.classes[index]),
    );
    this.model = next;
    if (pathsChanged || promoted.size > 0) {
      this.generations.push(next);
    }
    if (promoted.size > 0) {
      this.splitBalancedNodes(promoted);
    }
    // Capacity that grew may let waiting messages start.
    for (const channel of this.channels.values()) {
      this.dispatch(channel);
    }
  }

  /** A delay that becomes a component: a new runtime in the place of the empty one of the delay. */
  private promoteNode(node: SimulationNode): void {
    const runtime = createNodeRuntime(
      node,
      this.clock,
      this.streams,
      this.hosts,
      false,
      this.connectionQueueCapacity,
    );
    if (node.kind === "sql-database" && runtime.host === null) {
      runtime.disk = this.createPool(`node:${node.id}:disk`, 1);
    }
    this.runtimes.set(node.id, runtime);
    this.log("info", node.id, "node.added", `Node ${node.name} began to be simulated one by one.`);
  }

  /**
   * Puts work that was already waiting at a node into it when it begins to be simulated one by one:
   * `calls` calls that each need `serviceMs` of a core. The cores they occupy are taken, as many as
   * the node has and no more than the calls, and given back when the work they stand for would be
   * done (the same core-time, spread over the cores taken), so that what arrives next finds the
   * node as busy as the flow said it was. No call is counted: they were counted where they came
   * from. Deterministic: it draws nothing. A node with no cores of its own has nothing to hold.
   */
  seedBacklog(nodeId: string, work: { readonly calls: number; readonly serviceMs: number }): void {
    this.begin();
    const instances = this.instancesOf(nodeId).filter((instance) => !instance.retired);
    const perInstance = work.calls / Math.max(1, instances.length);
    instances.forEach((runtime, replicaIndex) => {
      const cpu = runtime.cpu;
      if (cpu === null || perInstance <= 0 || work.serviceMs <= 0) {
        return;
      }
      // As many cores as the work can use, free or not: a call in service now finishes as it would.
      const taken = Math.min(cpu.pool.capacity, Math.max(1, Math.round(perInstance)));
      cpu.pool.hold(taken);
      const holdMs = (perInstance * cpu.durationMs(work.serviceMs)) / taken;
      this.scheduler.scheduleAfter(holdMs, {
        type: "seed-release",
        nodeId,
        replicaIndex: this.replicaGroups.has(nodeId) ? replicaIndex : null,
        units: taken,
      });
    });
  }

  private onSeedRelease(nodeId: string, replicaIndex: number | null, units: number): void {
    const runtime =
      replicaIndex === null
        ? this.runtimes.get(nodeId)
        : this.replicaGroups.get(nodeId)?.[replicaIndex];
    for (let unit = 0; unit < units; unit += 1) {
      if (runtime !== undefined) {
        this.releaseCpu(runtime);
      }
    }
  }

  /** A node that was not there: a cache. It starts empty, whatever the run's cache start is. */
  private addNode(node: SimulationNode): void {
    const runtime = createNodeRuntime(
      node,
      this.clock,
      this.streams,
      this.hosts,
      false,
      this.connectionQueueCapacity,
    );
    if (node.kind === "sql-database" && runtime.host === null) {
      runtime.disk = this.createPool(`node:${node.id}:disk`, 1);
    }
    this.runtimes.set(node.id, runtime);
    this.log("info", node.id, "node.added", `Node ${node.name} was added.`);
  }

  /** The settings of a node that exists changed: its replicas, today. */
  private changeNode(runtime: NodeRuntime, node: SimulationNode): void {
    const before = runtime.node;
    runtime.node = node;
    if (
      (node.kind !== "application-server" && node.kind !== "worker") ||
      (before.kind !== "application-server" && before.kind !== "worker") ||
      node.replicas === before.replicas
    ) {
      return;
    }
    const group = this.replicaGroups.get(node.id);
    if (group === undefined) {
      this.resizeRuntime(runtime, node);
    } else {
      this.resizeGroup(group, node);
    }
    this.log(
      "info",
      node.id,
      "node.scaled",
      `Node ${node.name} now has ${String(node.replicas)} replicas (it had ${String(before.replicas)}).`,
    );
  }

  /** A node that is one pool takes the cores, slots and waiting room of its new replicas. */
  private resizeRuntime(runtime: NodeRuntime, node: SimulationNode): void {
    const cpu = calculateCpuCapacity(node);
    if (runtime.cpu !== null && cpu?.kind === "bounded") {
      runtime.cpu.resize(cpu.value);
    }
    const slots = calculateConcurrencySlots(node);
    if (runtime.slots !== null && slots?.kind === "bounded") {
      runtime.slots.resize(slots.value);
    }
    const room = calculateWaitingRoom(node);
    if (runtime.slotQueue !== null && room !== null) {
      runtime.slotQueue.setCapacity(room);
    }
    this.fillCpu(runtime);
    this.fillSlots(runtime);
  }

  /** A node balanced replica by replica gets replicas (empty) or retires the last ones. */
  private resizeGroup(group: NodeRuntime[], node: SimulationNode & { replicas: number }): void {
    const view = replicaView(node);
    for (const replica of group) {
      replica.node = view;
    }
    const wanted = node.replicas;
    // Retired replicas still count in the group until they are used again: a replica brought
    // back by a later scale-up is the first one that was retired.
    let live = group.filter((replica) => !replica.retired).length;
    for (const replica of group) {
      if (
        live < wanted &&
        replica.retired &&
        replica.slots?.isClosed !== true &&
        replica.cpu?.pool.isClosed !== true
      ) {
        replica.retired = false;
        live += 1;
      }
    }
    while (live < wanted) {
      const added = createNodeRuntime(
        view,
        this.clock,
        this.streams,
        this.hosts,
        false,
        this.connectionQueueCapacity,
      );
      // A replica that joins while the whole node is down is down too.
      const depth = Math.min(...group.map((replica) => replica.downDepth));
      added.downDepth = depth;
      added.routable = depth === 0;
      group.push(added);
      live += 1;
    }
    for (let index = group.length - 1; index >= 0 && live > wanted; index -= 1) {
      const replica = group[index];
      if (replica !== undefined && !replica.retired) {
        replica.retired = true;
        live -= 1;
        this.closeIfDrained(replica);
      }
    }
    // The balancers know how many replicas there are from the selectors they were made with.
    for (const key of [...this.selectors.keys()]) {
      if (key.endsWith(`->${node.id}`)) {
        this.selectors.delete(key);
      }
    }
  }

  /**
   * Replaces the arrivals still to come: the sources are the ones given, and only the times from
   * `fromMs` on (by default, the clock of the run) are used. Arrivals that were scheduled for the old sources are ignored. The hybrid
   * engine uses it when an intervention changes what reaches the region.
   */
  replaceArrivals(
    schedule: readonly { classIndex: number; timesMs: readonly number[] }[],
    fromMs: number = this.clock.now(),
  ): void {
    const now = fromMs;
    this.arrivalEpoch += 1;
    this.sources.splice(
      0,
      this.sources.length,
      ...schedule.map((entry) => ({
        classIndex: entry.classIndex,
        timesMs: entry.timesMs.filter((time) => time >= now),
        cursor: 0,
      })),
    );
    if (!this.started) {
      return;
    }
    this.sources.forEach((source, sourceIndex) => {
      const first = source.timesMs[0];
      if (first !== undefined) {
        this.scheduler.scheduleAt(first, {
          type: "request-arrival",
          sourceIndex,
          epoch: this.arrivalEpoch,
        });
      }
    });
  }

  /** Takes a node down now, as a failure at this moment of the run would. */
  failNode(nodeId: string, replicaIndex?: number): void {
    this.begin();
    this.onNodeFailure(nodeId, replicaIndex);
  }

  /** Brings a node back now. */
  recoverNode(nodeId: string, replicaIndex?: number): void {
    this.begin();
    this.onNodeRecovery(nodeId, replicaIndex);
  }

  /**
   * Stops new arrivals from the sources (requests already in the system carry on). The hybrid
   * engine uses it to end the region of one stretch of the run before starting the next.
   */
  closeArrivals(): void {
    this.arrivalsClosed = true;
  }

  private log(level: LogLevel, nodeId: string | null, code: string, message: string): void {
    this.logBuffer?.append({ atMs: this.clock.now(), level, nodeId, code, message });
  }

  /** A request is chosen for tracing with the probability asked for, from a stream of its own. */
  private sampleTrace(classIndex: number): TraceDraft | null {
    const sampling = this.traceSampling;
    if (sampling === null || this.traceStream.nextFloat() >= sampling.probability) {
      return null;
    }
    const id = this.nextTraceId;
    this.nextTraceId += 1;
    return new TraceDraft(
      id,
      this.model.classes[classIndex]?.id ?? "",
      this.clock.now(),
      traceWeight(sampling.probability),
    );
  }

  /** Adds the call that just ended to the trace of its request, if the request is traced. */
  private recordSpan(call: CallRecord, outcome: SpanOutcome): void {
    if (this.traceBuffer === null) {
      return;
    }
    const trace = this.requests.get(call.requestId)?.trace;
    if (trace === null || trace === undefined) {
      return;
    }
    const started = call.serviceStartedMs > 0 ? call.serviceStartedMs : this.clock.now();
    trace.addSpan({
      spanId: call.id,
      parentSpanId: call.parentCallId,
      nodeId: this.stepOf(call)?.nodeId ?? "",
      startMs: call.startedMs,
      endMs: this.clock.now(),
      queueWaitMs: Math.max(0, started - call.arrivedAtNodeMs),
      outcome,
    });
  }

  /** The request ended: its trace is complete and goes to the buffer. */
  private endTrace(request: RequestRecord, outcome: SpanOutcome): void {
    if (request.trace === null) {
      return;
    }
    this.traceBuffer?.add(request.trace.finish(this.clock.now(), outcome));
    request.trace = null;
  }

  /**
   * Counts a call on the connection it used, from the node that made it (or the client) to the
   * node that ran it, with how long it took and whether it ended in error.
   */
  private recordEdge(call: CallRecord, ok: boolean, outcome?: SpanOutcome): void {
    this.recordSpan(call, outcome ?? (ok ? "ok" : "failed"));
    const stats = this.edgeStatsOf(call);
    if (stats === undefined) {
      return;
    }
    stats.calls += 1;
    stats.latencySumMs += this.clock.now() - call.startedMs;
    if (!ok) {
      stats.errors += 1;
    }
  }

  /**
   * The counters of the connection a call goes through. Who calls whom is fixed by the path, so
   * the counters of each step are found once and kept, instead of building a key for every call.
   */
  private edgeStatsOf(call: CallRecord): EdgeStat | undefined {
    const path = this.pathOf(call.classIndex, call.generation);
    if (path === undefined) {
      return undefined;
    }
    let ofSteps = this.stepEdgeStats.get(path);
    if (ofSteps === undefined) {
      ofSteps = [];
      this.stepEdgeStats.set(path, ofSteps);
    }
    const known = ofSteps[call.stepIndex];
    if (known !== undefined) {
      return known;
    }
    const to = path.steps[call.stepIndex]?.nodeId;
    if (to === undefined) {
      return undefined;
    }
    const parentIndex = path.tree[call.stepIndex]?.parentIndex ?? null;
    const from = parentIndex === null ? "client" : (path.steps[parentIndex]?.nodeId ?? "client");
    const key = `${from}->${to}`;
    let stats = this.edgeStats.get(key);
    if (stats === undefined) {
      stats = { from, to, calls: 0, errors: 0, latencySumMs: 0 };
      this.edgeStats.set(key, stats);
    }
    ofSteps[call.stepIndex] = stats;
    return stats;
  }

  /** Virtual time of the run, in milliseconds. */
  get nowMs(): number {
    return this.clock.now();
  }

  /** Whether nothing is left to happen. */
  get isIdle(): boolean {
    return this.started && this.scheduler.pendingCount === 0;
  }

  /**
   * Runs every event up to and including `untilMs` and stops there, so a caller can look at the
   * run and carry on. The events after that moment stay scheduled.
   */
  advanceTo(untilMs: number): void {
    this.begin();
    this.runEvents(untilMs);
  }

  /** The result of the run so far (the whole result, once it is idle). */
  finish(): DiscreteEventResult {
    return this.buildResult();
  }

  /** The counters of the run so far, which only ever grow. */
  snapshot(): DiscreteEventSnapshot {
    return {
      timeMs: this.clock.now(),
      eventsProcessed: this.scheduler.dispatchedCount,
      classes: this.model.classes.map((requestClass) => {
        const tally = this.tally(requestClass.index);
        return {
          requestClassId: requestClass.id,
          arrived: tally.arrived,
          completed: tally.completed,
          rejected: tally.rejected,
          timedOut: tally.timedOut,
          failed: tally.failed,
          latencySumMs: tally.latency.mean() * tally.latency.count,
          latencyBuckets: tally.buckets.data(),
        };
      }),
      traces: this.traceBuffer?.list() ?? [],
      logs: this.logBuffer?.list() ?? [],
      logsWritten: this.logBuffer?.written ?? 0,
      logsSuppressed: this.logBuffer?.suppressed ?? 0,
      asyncPaths: [...this.channels.values()].map((channel) => ({
        queueNodeId: channel.queueNodeId,
        workerNodeId: channel.workerNodeId,
        published: channel.published,
        started: channel.started,
        completed: channel.completed,
        failed: channel.failed,
        expired: channel.expired,
        rejected: channel.rejected,
        backlog: channel.queue.length,
        oldestMessageAgeMs:
          channel.queue.length === 0
            ? 0
            : this.clock.now() - (channel.queue.peekItem()?.publishedAtMs ?? this.clock.now()),
        sojournTotalMs: channel.sojournMs.mean() * channel.sojournMs.count,
      })),
      edges: [...this.edgeStats.values()].map((stats) => ({ ...stats })),
      nodes: this.model.input.nodes.map((node) => {
        const instances = this.instancesOf(node.id);
        const sum = (pick: (instance: NodeRuntime) => number) =>
          instances.reduce((total, instance) => total + pick(instance), 0);
        return {
          nodeId: node.id,
          arrivals: sum((instance) => instance.arrivals),
          rejections: sum((instance) => instance.rejections),
          completedCalls: sum((instance) => instance.completedCalls),
          sojournTotalMs: sum((instance) => instance.sojournTotalMs),
          queued: sum(
            (instance) =>
              (instance.slotQueue?.length ?? 0) + (instance.connectionQueue?.length ?? 0),
          ),
          slotsInUse: sum((instance) => instance.slots?.inUse ?? 0),
          cpuBusyMs: sum(
            (instance) => (instance.cpu?.pool.busyIntegralMs() ?? 0) * (instance.cpu?.speed ?? 1),
          ),
          // A replica taken away counts for its capacity only while it still holds work.
          cpuCores: sum((instance) =>
            isRetiredAndIdle(instance) ? 0 : (instance.cpu?.totalCores ?? 0),
          ),
          slotBusyMs: sum((instance) => instance.slots?.busyIntegralMs() ?? 0),
          slots: sum((instance) =>
            isRetiredAndIdle(instance) ? 0 : (instance.slots?.capacity ?? 0),
          ),
          cacheLookups: sum((instance) => instance.cache?.lookups ?? 0),
          cacheHits: sum((instance) => instance.cache?.hits ?? 0),
          cacheOccupancyItems: sum(
            (instance) => instance.cache?.occupancyItems(this.clock.now()) ?? 0,
          ),
        };
      }),
    };
  }

  /**
   * A resource shared by processor sharing, woken through the scheduler. A task is a call, and
   * it finishes by the call's CPU or disk work ending.
   */
  private createPool(poolId: string, capacity: number): ProcessorSharingPool {
    const pool: ProcessorSharingPool = new ProcessorSharingPool(capacity, this.clock, {
      scheduleWakeUp: (delayMs) =>
        this.scheduler.scheduleAfter(delayMs, { type: "pool-complete", poolId }),
      cancelWakeUp: (token) => {
        this.scheduler.cancel(token);
      },
      onComplete: (callId) => {
        if (poolId.endsWith(":disk")) {
          this.onDiskComplete(callId);
        } else {
          this.onCpuComplete(callId);
        }
      },
    });
    this.pools.set(poolId, pool);
    return pool;
  }

  /** The CPU and the disk of a physical server, shared by the nodes nested in it. */
  private createHost(node: SimulationNode, cores: number): HostRuntime {
    const diskIops =
      node.kind === "physical-server"
        ? Math.min(node.diskIops, node.resourceLimits.diskIops ?? node.diskIops)
        : 0;
    return {
      hostId: node.id,
      cpu: this.createPool(`host:${node.id}:cpu`, cores),
      disk: this.createPool(`host:${node.id}:disk`, 1),
      diskIops,
    };
  }

  /** Dispatches events until none is left, the time limit passes or the run is cancelled. */
  private runEvents(untilMs: number): void {
    const limitMs = Math.min(untilMs, this.maxSimulatedTimeMs);
    let sinceCheck = 0;
    for (;;) {
      const next = this.scheduler.peekTime();
      if (next === null || next > limitMs) {
        return;
      }
      this.scheduler.step((event) => {
        this.handle(event);
      });
      sinceCheck += 1;
      if (sinceCheck >= this.cancelCheckIntervalEvents) {
        sinceCheck = 0;
        if (this.shouldCancel()) {
          this.cancelRun();
          return;
        }
      }
    }
  }

  /**
   * Stops the run safely: every call that is in progress gives back what it holds (cores, slots,
   * connections, shared CPU and disk) without any waiting call being started in its place, and
   * nothing more is scheduled.
   */
  private cancelRun(): void {
    this.cancelled = true;
    this.tearingDown = true;
    for (const call of [...this.calls.values()]) {
      if (this.calls.has(call.id)) {
        this.cancelCall(call);
      }
    }
    this.requests.clear();
    this.scheduler.clear();
    this.tearingDown = false;
  }

  /**
   * How many resources are held and calls are waiting right now: cores, slots, connections,
   * tasks on shared CPUs and disks, and calls in queues. It is zero when a run is over, however
   * it ended.
   */
  heldResources(): number {
    let held = 0;
    for (const runtime of [...this.runtimes.keys()].flatMap((id) => this.instancesOf(id))) {
      held += runtime.slots?.inUse ?? 0;
      held += runtime.connections?.inUse ?? 0;
      held += runtime.cpu?.pool.inUse ?? 0;
      held += runtime.cpu?.waiting.length ?? 0;
      held += runtime.slotQueue?.length ?? 0;
      held += runtime.connectionQueue?.length ?? 0;
      held += runtime.disk?.running ?? 0;
    }
    for (const host of this.hosts.values()) {
      held += host.cpu.running + host.disk.running;
    }
    return held;
  }

  private handle(event: SimulationEvent): void {
    switch (event.type) {
      case "request-arrival":
        this.onRequestArrival(event.sourceIndex, event.epoch);
        return;
      case "call-arrive":
        this.onCallArrive(event.callId);
        return;
      case "cpu-complete":
        this.onCpuComplete(event.callId);
        return;
      case "user-ready":
        this.onUserReady(event.userId);
        return;
      case "warmup-end":
        this.onWarmupEnd();
        return;
      case "message-expire":
        this.onMessageExpire(event.channelKey);
        return;
      case "reconfigure":
        this.onReconfigure();
        return;
      case "seed-release":
        this.onSeedRelease(event.nodeId, event.replicaIndex, event.units);
        return;
      case "node-failure":
        this.onNodeFailure(event.nodeId, event.replicaIndex);
        return;
      case "node-recovery":
        this.onNodeRecovery(event.nodeId, event.replicaIndex);
        return;
      case "health-update":
        this.onHealthUpdate(event.nodeId, event.replicaIndex);
        return;
      case "pool-complete":
        this.pools.get(event.poolId)?.wake();
        return;
      case "hold-complete":
        this.onHoldComplete(event.callId);
        return;
      case "call-return":
        this.onCallReturn(event.callId);
        return;
      case "client-timeout":
        this.onClientTimeout(event.requestId);
        return;
      case "call-timeout":
        this.onCallTimeout(event.callId);
        return;
      case "retry-due":
        this.onRetryDue(event);
        return;
      default:
        assertNever(event);
    }
  }

  private onRequestArrival(sourceIndex: number, epoch: number): void {
    const source = this.sources[sourceIndex];
    if (source === undefined || this.arrivalsClosed || epoch !== this.arrivalEpoch) {
      return;
    }
    const classIndex = source.classIndex;
    source.cursor += 1;
    const next = source.timesMs[source.cursor];
    if (next !== undefined) {
      this.scheduler.scheduleAt(next, {
        type: "request-arrival",
        sourceIndex,
        epoch: this.arrivalEpoch,
      });
    }
    this.startRequest(classIndex, null);
  }

  /** A user of a closed workload sends a request, if the workload is still going. */
  private onUserReady(userId: number): void {
    const duration = this.model.input.workload.durationMs;
    if (this.clock.now() >= duration) {
      return;
    }
    this.startRequest(this.pickClassForUser(), userId);
  }

  private pickClassForUser(): number {
    const { classMix } = this.model.input.workload;
    const total = classMix.reduce((sum, share) => sum + share.weight, 0);
    let draw = this.userStream.nextFloat() * total;
    for (const share of classMix) {
      draw -= share.weight;
      if (draw < 0) {
        return this.model.classes.findIndex((entry) => entry.id === share.requestClassId);
      }
    }
    return this.model.classes.findIndex((entry) => entry.id === classMix.at(-1)?.requestClassId);
  }

  /** When a request that a user sent ends, the user thinks and then sends the next one. */
  private endOfRequest(request: RequestRecord): void {
    const population = this.model.input.population;
    if (request.userId === null || population === undefined) {
      return;
    }
    this.scheduler.scheduleAfter(sampleThinkTimeMs(population.thinkTimeMs, this.userStream), {
      type: "user-ready",
      userId: request.userId,
    });
  }

  private startRequest(classIndex: number, userId: number | null): void {
    if (this.requests.size >= this.maxInFlightRequests) {
      throw new ExecutionError(
        "TOO_MANY_REQUESTS_IN_FLIGHT",
        `More than ${String(this.maxInFlightRequests)} requests are in progress at once: the system is not keeping up.`,
      );
    }
    const request: RequestRecord = {
      id: this.nextRequestId,
      kind: "request",
      channelKey: null,
      jobReplica: null,
      userId,
      classIndex,
      generation: this.generations.length - 1,
      arrivalMs: this.clock.now(),
      status: "active",
      timeoutHandle: null,
      leafCallId: null,
      trace: this.sampleTrace(classIndex),
      measured: this.clock.now() >= this.warmupMs,
      cutoffStep: Number.POSITIVE_INFINITY,
    };
    this.nextRequestId += 1;
    this.requests.set(request.id, request);
    this.tallyOf(request).arrived += 1;
    request.timeoutHandle = this.scheduler.scheduleAfter(this.classOf(request).clientTimeoutMs, {
      type: "client-timeout",
      requestId: request.id,
    });
    this.invokeStep(request.id, request.classIndex, 0, null, 0);
  }

  /**
   * Starts one attempt of the call of a step: it reaches its node after the network delay, and
   * the caller gives up on it if the edge has a timeout and it takes longer.
   */
  private invokeStep(
    requestId: RequestId,
    classIndex: number,
    stepIndex: number,
    parent: CallRecord | null,
    attempt: number,
    replica: number | null = null,
  ): void {
    const call: CallRecord = {
      id: this.nextCallId,
      requestId,
      classIndex,
      generation: this.requests.get(requestId)?.generation ?? 0,
      stepIndex,
      parentCallId: parent?.id ?? null,
      nextChild: 0,
      holdsSlot: false,
      attempt,
      abandoned: parent?.abandoned ?? false,
      timeoutHandle: null,
      replica: replica ?? 0,
      preselected: replica !== null,
      blockedOn: null,
      phase: "in-flight",
      startedMs: this.clock.now(),
      serviceStartedMs: 0,
      arrivedAtNodeMs: 0,
      parts: 0,
      cpuHeld: false,
      hostCpuTask: false,
      diskTask: false,
      holdsConnection: false,
      holdHandle: null,
      handle: null,
      workMs: 0,
    };
    this.nextCallId += 1;
    this.calls.set(call.id, call);
    const request = this.requests.get(requestId);
    if (request !== undefined && !call.abandoned) {
      request.leafCallId = call.id;
    }
    const step = this.pathOf(classIndex, call.generation)?.tree[stepIndex];
    // The edge adds its one-way latency once per call, as in the analytical model.
    call.handle = this.scheduler.scheduleAfter(step?.routeLatencyMs ?? 0, {
      type: "call-arrive",
      callId: call.id,
    });
    const timeoutMs = step?.connection?.timeoutMs ?? null;
    if (timeoutMs !== null) {
      call.timeoutHandle = this.scheduler.scheduleAfter(timeoutMs, {
        type: "call-timeout",
        callId: call.id,
      });
    }
  }

  private onCallArrive(callId: CallId): void {
    const call = this.calls.get(callId);
    const routed = call === undefined ? true : this.chooseReplica(call);
    const runtime = call === undefined ? undefined : this.runtimeOf(call);
    if (call === undefined || runtime === undefined) {
      return;
    }
    const request = this.requests.get(call.requestId);
    call.handle = null;
    runtime.arrivals += 1;
    runtime.cache?.recordLookup(this.clock.now());
    // Load balancers are transparent: they add latency (above) and see the traffic that crosses.
    const crossed = this.pathOf(call.classIndex, call.generation)?.tree[call.stepIndex]
      ?.loadBalancerIds;
    for (const loadBalancerId of crossed ?? []) {
      const balancer = this.runtimes.get(loadBalancerId);
      if (balancer !== undefined) {
        balancer.arrivals += 1;
      }
    }

    call.arrivedAtNodeMs = this.clock.now();

    if (!routed || runtime.downDepth > 0) {
      // Nothing answers at a node that is down: the connection is refused.
      runtime.refusals += 1;
      this.cancelCall(call);
      this.failCall(call, "unavailable");
      return;
    }
    if (this.admit(call, runtime)) {
      return;
    }
    if (request?.status !== "active" || call.abandoned) {
      // Nobody is waiting for the answer any more, so it does not take a place in the queue.
      runtime.expired += 1;
      this.cancelCall(call);
      this.failCall(call, "expired");
      return;
    }
    const queued = this.enqueue(call, runtime);
    if (queued) {
      return;
    }
    runtime.rejections += 1;
    this.cancelCall(call);
    this.failCall(call, "rejected");
  }

  /** Whether the call needs a connection to the database, which is what the step holds. */
  private needsConnection(call: CallRecord, runtime: NodeRuntime): boolean {
    return runtime.connections !== null && (this.stepOf(call)?.connectionHoldTimeMs ?? 0) > 0;
  }

  /**
   * Takes what the call needs to start (a concurrency slot, a connection) if it is free, and
   * starts the service. Returns false when the call has to wait.
   */
  private admit(call: CallRecord, runtime: NodeRuntime): boolean {
    if (runtime.slots !== null) {
      if (!runtime.slots.tryAcquire()) {
        return false;
      }
      call.holdsSlot = true;
    } else if (this.needsConnection(call, runtime)) {
      if (runtime.connections?.tryAcquire() !== true) {
        return false;
      }
      this.recordConnectionWait(call, runtime);
      call.holdsConnection = true;
    }
    this.beginService(call, runtime);
    return true;
  }

  /** Puts the call in the queue of the resource it is waiting for, if there is room. */
  private enqueue(call: CallRecord, runtime: NodeRuntime): boolean {
    if (runtime.slots !== null) {
      if (runtime.slotQueue?.offer(call.id, call) !== "queued") {
        return false;
      }
      call.phase = "waiting-slot";
      return true;
    }
    if (runtime.connectionQueue?.offer(call.id, call) !== "queued") {
      return false;
    }
    call.phase = "waiting-connection";
    return true;
  }

  private recordConnectionWait(call: CallRecord, runtime: NodeRuntime): void {
    runtime.connectionWaits += 1;
    runtime.connectionWaitTotalMs += this.clock.now() - call.arrivedAtNodeMs;
  }

  /**
   * The call has what it needs at the node and its work begins. A step has up to three pieces
   * that run side by side, and it is done when the last one is: the CPU work, the time it keeps
   * its connection, and its disk operations.
   */
  private beginService(call: CallRecord, runtime: NodeRuntime): void {
    call.serviceStartedMs = this.clock.now();
    const step = this.stepOf(call);
    const holdMs = runtime.connections === null ? 0 : (step?.connectionHoldTimeMs ?? 0);
    const diskOperations = runtime.connections === null ? 0 : (step?.diskIops ?? 0);
    call.parts = 1 + (holdMs > 0 ? 1 : 0) + (diskOperations > 0 ? 1 : 0);

    if (holdMs > 0) {
      call.holdHandle = this.scheduler.scheduleAfter(
        sampleServiceTime(this.serviceTime, holdMs, runtime.stream),
        { type: "hold-complete", callId: call.id },
      );
    }
    if (diskOperations > 0) {
      const disk = runtime.host?.disk ?? runtime.disk;
      const iops = runtime.host === null ? runtime.diskIops : runtime.host.diskIops;
      if (disk !== null && iops > 0) {
        call.diskTask = true;
        disk.start(call.id, (diskOperations * MILLISECONDS_PER_SECOND) / iops);
      } else {
        this.partDone(call);
      }
    }
    if (runtime.cpu === null) {
      call.workMs = this.drawWorkMs(call, runtime);
      this.runWork(call, runtime, call.workMs);
      return;
    }
    if (runtime.cpu.pool.tryAcquire()) {
      call.cpuHeld = true;
      this.startCpu(call, runtime);
    } else {
      runtime.cpu.waiting.offer(call.id, call);
      call.phase = "waiting-cpu";
    }
  }

  private startCpu(call: CallRecord, runtime: NodeRuntime): void {
    const cpu = runtime.cpu;
    if (cpu === null) {
      return;
    }
    call.workMs = this.drawWorkMs(call, runtime);
    this.runWork(call, runtime, cpu.durationMs(call.workMs));
  }

  /**
   * The call computes for `durationMs` at full speed. On a shared host the time stretches with
   * the other tasks running there; otherwise the end of the work is simply scheduled.
   */
  private runWork(call: CallRecord, runtime: NodeRuntime, durationMs: number): void {
    call.phase = "computing";
    if (runtime.host !== null) {
      call.hostCpuTask = true;
      runtime.host.cpu.start(call.id, durationMs);
      return;
    }
    call.handle = this.scheduler.scheduleAfter(durationMs, {
      type: "cpu-complete",
      callId: call.id,
    });
  }

  private drawWorkMs(call: CallRecord, runtime: NodeRuntime): number {
    const workMs = this.stepOf(call)?.cpuTimeMs ?? 0;
    return sampleServiceTime(this.serviceTime, workMs, runtime.stream);
  }

  /** The CPU work of a call ends. */
  private onCpuComplete(callId: CallId): void {
    const call = this.calls.get(callId);
    const runtime = call === undefined ? undefined : this.runtimeOf(call);
    if (call === undefined || runtime === undefined) {
      return;
    }
    call.handle = null;
    call.hostCpuTask = false;
    if (call.cpuHeld) {
      call.cpuHeld = false;
      this.releaseCpu(runtime);
    }
    if (call.abandoned || this.requests.get(call.requestId)?.status !== "active") {
      runtime.wastedCpuMs += call.workMs;
    }
    this.lookUp(call, runtime);
    this.partDone(call);
  }

  /** The time a call keeps its connection is over. */
  private onHoldComplete(callId: CallId): void {
    const call = this.calls.get(callId);
    const runtime = call === undefined ? undefined : this.runtimeOf(call);
    if (call === undefined || runtime === undefined) {
      return;
    }
    call.holdHandle = null;
    this.releaseConnection(call, runtime);
    this.partDone(call);
  }

  /** The disk operations of a call are done. */
  private onDiskComplete(callId: CallId): void {
    const call = this.calls.get(callId);
    if (call === undefined) {
      return;
    }
    call.diskTask = false;
    this.partDone(call);
  }

  /** One piece of the step is done; when the last one is, the step is. */
  private partDone(call: CallRecord): void {
    call.parts -= 1;
    if (call.parts > 0) {
      return;
    }
    const runtime = this.runtimeOf(call);
    if (runtime !== undefined) {
      runtime.completedCalls += 1;
      runtime.sojournTotalMs += this.clock.now() - call.arrivedAtNodeMs;
    }
    if (runtime !== undefined && this.stepOf(call)?.queryType !== undefined) {
      const key = this.stepOf(call)?.queryType ?? "";
      const stats = runtime.queryStats.get(key) ?? { count: 0, totalMs: 0 };
      stats.count += 1;
      stats.totalMs += this.clock.now() - call.arrivedAtNodeMs;
      runtime.queryStats.set(key, stats);
    }
    // The call is not computing any more, but it keeps its slot while the calls it made are
    // still running: a caller waits for its dependencies without using CPU, yet it is not free.
    call.phase = "waiting-children";
    this.advance(call);
  }

  /**
   * A step hands a message to a queue for a worker to process later. Returns false when the queue
   * is full: the publish fails, and the publisher with it.
   */
  private publish(call: CallRecord, childStep: number): boolean {
    const runtime = this.runtimeOf(call);
    const workerId = this.pathOf(call.classIndex, call.generation)?.steps[childStep]?.nodeId;
    if (runtime?.node.kind !== "message-queue" || workerId === undefined) {
      return true;
    }
    const key = `${runtime.node.id}->${workerId}`;
    let channel = this.channels.get(key);
    if (channel === undefined) {
      channel = new MessageChannel(
        runtime.node.id,
        workerId,
        runtime.node.retentionMs,
        runtime.node.maxMessages,
        this.clock,
      );
      this.channels.set(key, channel);
    }
    channel.expired += channel.queue.purgeExpired().length;
    const now = this.clock.now();
    const message: MessageRecord = {
      key: this.nextMessageKey,
      classIndex: call.classIndex,
      generation: call.generation,
      stepIndex: childStep,
      publishedAtMs: now,
    };
    this.nextMessageKey += 1;
    if (channel.queue.offer(message.key, message, now + channel.retentionMs) === "rejected") {
      if (this.queueFullPolicy === "block") {
        // Backpressure: the producer waits, holding what it holds, until there is room.
        channel.blocked.set(call.id, { callId: call.id, stepIndex: childStep, since: now });
        channel.blockedPublishes += 1;
        channel.peakBlocked = Math.max(channel.peakBlocked, channel.blocked.size);
        call.blockedOn = channel.key;
        return false;
      }
      channel.rejected += 1;
      runtime.rejections += 1;
      this.cancelCall(call);
      this.failCall(call, "rejected");
      return false;
    }
    channel.published += 1;
    this.scheduleExpiry(channel);
    this.dispatch(channel);
    return true;
  }

  /** Makes sure the oldest message is dropped on time, when its retention ends. */
  private scheduleExpiry(channel: MessageChannel): void {
    if (channel.expiryHandle !== null) {
      this.scheduler.cancel(channel.expiryHandle);
      channel.expiryHandle = null;
    }
    const deadline = channel.queue.peekDeadline();
    if (deadline !== undefined) {
      channel.expiryHandle = this.scheduler.scheduleAt(deadline, {
        type: "message-expire",
        channelKey: channel.key,
      });
    }
  }

  private onMessageExpire(channelKey: string): void {
    const channel = this.channels.get(channelKey);
    if (channel === undefined) {
      return;
    }
    channel.expiryHandle = null;
    channel.expired += channel.queue.purgeExpired().length;
    this.scheduleExpiry(channel);
    this.admitBlockedPublishers(channel);
  }

  /** Room opened in the queue: the producers that waited publish, in the order they came. */
  private admitBlockedPublishers(channel: MessageChannel): void {
    for (const waiting of [...channel.blocked.values()]) {
      if (channel.queue.length >= channel.queue.capacity) {
        return;
      }
      channel.blocked.delete(waiting.callId);
      const call = this.calls.get(waiting.callId);
      if (call === undefined) {
        continue;
      }
      call.blockedOn = null;
      channel.blockedMs.record(this.clock.now() - waiting.since);
      if (this.publish(call, waiting.stepIndex)) {
        this.advance(call);
      }
      if (channel.blocked.has(waiting.callId)) {
        return;
      }
    }
  }

  /** Starts a job for each waiting message while the worker has room for one. */
  private dispatch(channel: MessageChannel): void {
    const worker = this.runtimes.get(channel.workerNodeId);
    const broker = this.runtimes.get(channel.queueNodeId);
    if ((worker?.downDepth ?? 0) > 0 || (broker?.downDepth ?? 0) > 0) {
      // A message is not delivered while the queue or the worker is down; it waits.
      return;
    }
    const group = this.replicaGroups.get(channel.workerNodeId);
    const capacity = worker?.slots?.capacity ?? Infinity;
    while (group !== undefined || channel.activeJobs < capacity) {
      // Competing consumers: the replicas of a worker each take a message when they have room.
      const replica = group === undefined ? null : this.consumerWithRoom(channel, group);
      if (group !== undefined && replica === null) {
        break;
      }
      const { next, expired } = channel.queue.take();
      channel.expired += expired.length;
      if (next === undefined) {
        break;
      }
      if (replica !== null) {
        channel.activeByReplica[replica] = (channel.activeByReplica[replica] ?? 0) + 1;
      }
      this.startJob(channel, next, replica);
    }
    this.scheduleExpiry(channel);
    this.admitBlockedPublishers(channel);
  }

  /**
   * The replica that takes the next message: the one running the fewest jobs among those that are
   * up and have a free slot, and equals take turns. Null when none can take one.
   */
  private consumerWithRoom(channel: MessageChannel, group: readonly NodeRuntime[]): number | null {
    let best: number | null = null;
    let bestLoad = Number.POSITIVE_INFINITY;
    for (let offset = 0; offset < group.length; offset += 1) {
      const index = (channel.nextReplica + offset) % group.length;
      const replica = group[index];
      const active = channel.activeByReplica[index] ?? 0;
      const usable =
        replica?.downDepth === 0 &&
        !replica.retired &&
        active < (replica.slots?.capacity ?? Infinity);
      if (usable && active < bestLoad) {
        best = index;
        bestLoad = active;
      }
    }
    if (best !== null) {
      channel.nextReplica = (best + 1) % group.length;
    }
    return best;
  }

  /** The worker takes a message: from here the job has a lifecycle of its own. */
  private startJob(channel: MessageChannel, message: MessageRecord, replica: number | null): void {
    channel.activeJobs += 1;
    channel.started += 1;
    channel.waitMs.record(this.clock.now() - message.publishedAtMs);
    const job: RequestRecord = {
      id: this.nextRequestId,
      kind: "job",
      channelKey: channel.key,
      jobReplica: replica,
      userId: null,
      classIndex: message.classIndex,
      generation: message.generation,
      arrivalMs: message.publishedAtMs,
      status: "active",
      timeoutHandle: null,
      leafCallId: null,
      trace: null,
      measured: true,
      cutoffStep: Number.POSITIVE_INFINITY,
    };
    this.nextRequestId += 1;
    this.requests.set(job.id, job);
    this.invokeStep(job.id, message.classIndex, message.stepIndex, null, 0, replica);
  }

  private endJob(job: RequestRecord, outcome: "completed" | "failed"): void {
    const channel = this.channels.get(job.channelKey ?? "");
    if (channel === undefined) {
      return;
    }
    channel.activeJobs -= 1;
    if (job.jobReplica !== null) {
      channel.activeByReplica[job.jobReplica] = (channel.activeByReplica[job.jobReplica] ?? 1) - 1;
    }
    if (outcome === "completed") {
      channel.completed += 1;
      channel.sojournMs.record(this.clock.now() - job.arrivalMs);
    } else {
      channel.failed += 1;
    }
    this.dispatch(channel);
  }

  /**
   * The warm-up is over: what is averaged over time (use of resources, queue lengths) starts again
   * from now, and the calls and rejections counted so far are set aside. The requests that
   * arrived earlier are not counted in the classes either (see `measured`).
   */
  private onWarmupEnd(): void {
    this.measuredFromMs = this.clock.now();
    for (const nodeId of this.runtimes.keys()) {
      let arrivals = 0;
      let rejections = 0;
      for (const instance of this.instancesOf(nodeId)) {
        arrivals += instance.arrivals;
        rejections += instance.rejections;
        instance.slots?.resetStats();
        instance.slotQueue?.resetStats();
        instance.connections?.resetStats();
        instance.connectionQueue?.resetStats();
        instance.cpu?.pool.resetStats();
        instance.cpu?.resetStats();
        instance.cpu?.waiting.resetStats();
        instance.disk?.resetStats();
      }
      this.warmupBaseline.set(nodeId, { arrivals, rejections });
    }
    for (const host of this.hosts.values()) {
      host.cpu.resetStats();
      host.disk.resetStats();
    }
  }

  /** A node, and everything nested in it, stops: the work it was doing is lost. */
  private onNodeFailure(nodeId: string, replicaIndex?: number): void {
    const affected = this.affectedBy(nodeId, replicaIndex);
    this.log("error", nodeId, "node.failed", `Node ${nodeId} went down.`);
    this.scheduleHealthUpdates(affected, (check) => check.detectionMs);
    for (const runtime of affected) {
      if (runtime.downDepth === 0) {
        runtime.downSinceMs = this.clock.now();
      }
      runtime.downDepth += 1;
    }
    const lost = [...this.calls.values()].filter((call) => {
      const runtime = this.runtimeOf(call);
      return runtime !== undefined && affected.includes(runtime) && call.phase !== "in-flight";
    });
    for (const call of lost) {
      if (this.calls.has(call.id)) {
        this.crashCall(call);
      }
    }
  }

  private onNodeRecovery(nodeId: string, replicaIndex?: number): void {
    const now = this.clock.now();
    const affected = this.affectedBy(nodeId, replicaIndex);
    this.log("info", nodeId, "node.recovered", `Node ${nodeId} came back.`);
    this.scheduleHealthUpdates(affected, (check) => check.recoveryMs);
    for (const runtime of affected) {
      if (runtime.downDepth === 0) {
        continue;
      }
      runtime.downDepth -= 1;
      if (runtime.downDepth === 0) {
        runtime.downtimeMs += now - runtime.downSinceMs;
        // A cache that went down comes back empty.
        runtime.cache?.restart(now);
      }
    }
    for (const channel of this.channels.values()) {
      this.dispatch(channel);
    }
  }

  /** The node and the nodes nested in it. */
  private affectedBy(nodeId: string, replicaIndex?: number): NodeRuntime[] {
    return this.model.input.nodes
      .filter((node) => node.id === nodeId || node.hostId === nodeId)
      .flatMap((node) => {
        const instances = this.instancesOf(node.id);
        const only =
          node.id === nodeId && replicaIndex !== undefined ? instances[replicaIndex] : undefined;
        return only === undefined
          ? replicaIndex !== undefined && node.id === nodeId
            ? []
            : instances
          : [only];
      });
  }

  /** The balancer notices, after the time of its health check, that replicas changed state. */
  private scheduleHealthUpdates(
    affected: readonly NodeRuntime[],
    delayOf: (check: HealthCheckOptions) => number,
  ): void {
    for (const [nodeId, group] of this.replicaGroups) {
      // The options override what the project says; without either there is no health check.
      const check = this.healthCheck ?? this.groupBalancers.get(nodeId)?.healthCheck ?? null;
      if (check === null) {
        continue;
      }
      group.forEach((replica, replicaIndex) => {
        if (affected.includes(replica)) {
          this.scheduler.scheduleAfter(delayOf(check), {
            type: "health-update",
            nodeId,
            replicaIndex,
          });
        }
      });
    }
  }

  /** The balancer's view of a replica catches up with the truth. */
  private onHealthUpdate(nodeId: string, replicaIndex: number): void {
    const replica = this.replicaGroups.get(nodeId)?.[replicaIndex];
    if (replica !== undefined) {
      replica.routable = replica.downDepth === 0;
    }
  }

  /** A call was running on a node that went down: it is lost, and its caller gets an error. */
  private crashCall(call: CallRecord): void {
    const runtime = this.runtimeOf(call);
    const request = this.requests.get(call.requestId);
    if (runtime !== undefined) {
      runtime.refusals += 1;
    }
    if (request !== undefined && !call.abandoned) {
      // What the crashed call had started goes on without anyone to answer to.
      const chain = this.chainOf(request);
      const position = chain.findIndex((entry) => entry.id === call.id);
      for (const entry of position > 0 ? chain.slice(0, position) : []) {
        entry.abandoned = true;
      }
    }
    this.cancelCall(call);
    this.failCall(call, "unavailable");
  }

  /** A cache answers: on a hit the path ends here, and the steps after it are not run. */
  private lookUp(call: CallRecord, runtime: NodeRuntime): void {
    if (runtime.cache === null) {
      return;
    }
    if (runtime.cacheStream.nextFloat() < runtime.cache.hitProbability(this.clock.now())) {
      runtime.cache.hits += 1;
      const request = this.requests.get(call.requestId);
      if (request !== undefined) {
        request.cutoffStep = Math.min(request.cutoffStep, call.stepIndex);
      }
    } else {
      runtime.cache.recordMiss(this.clock.now(), runtime.cacheCauseStream);
    }
  }

  /** Gives a core back and puts the call that waited longest on it. */
  private releaseCpu(runtime: NodeRuntime): void {
    if (runtime.cpu === null) {
      return;
    }
    runtime.cpu.pool.release();
    if (this.tearingDown) {
      return;
    }
    this.fillCpu(runtime);
    this.closeIfDrained(runtime);
  }

  /**
   * A replica that was taken away and has nothing left to serve stops counting for the capacity of
   * its node from this moment: its use is compared with the time it was there, not with the whole run.
   */
  private closeIfDrained(runtime: NodeRuntime): void {
    if (
      !runtime.retired ||
      (runtime.slots?.inUse ?? 0) > 0 ||
      (runtime.slotQueue?.length ?? 0) > 0 ||
      (runtime.cpu?.pool.inUse ?? 0) > 0 ||
      (runtime.cpu?.waiting.length ?? 0) > 0
    ) {
      return;
    }
    runtime.slots?.close();
    runtime.cpu?.close();
  }

  private releaseSlot(call: CallRecord, runtime: NodeRuntime): void {
    if (!call.holdsSlot || runtime.slots === null) {
      return;
    }
    call.holdsSlot = false;
    runtime.slots.release();
    if (this.tearingDown) {
      return;
    }
    this.fillSlots(runtime);
    this.closeIfDrained(runtime);
  }

  private releaseConnection(call: CallRecord, runtime: NodeRuntime): void {
    if (!call.holdsConnection || runtime.connections === null) {
      return;
    }
    call.holdsConnection = false;
    runtime.connections.release();
    if (this.tearingDown) {
      return;
    }
    this.fillConnections(runtime);
  }

  /** Starts the calls waiting for a core while there are cores free. */
  private fillCpu(runtime: NodeRuntime): void {
    const cpu = runtime.cpu;
    while (cpu !== null && cpu.pool.available > 0) {
      const { next } = cpu.waiting.take();
      if (next === undefined) {
        return;
      }
      cpu.pool.tryAcquire();
      next.cpuHeld = true;
      this.startCpu(next, runtime);
    }
  }

  /** Starts the calls waiting for a slot while there are slots free. */
  private fillSlots(runtime: NodeRuntime): void {
    while (runtime.slots !== null && runtime.slots.available > 0) {
      const { next } = runtime.slotQueue?.take() ?? { next: undefined };
      if (next === undefined) {
        return;
      }
      runtime.slots.tryAcquire();
      next.holdsSlot = true;
      this.beginService(next, runtime);
    }
  }

  /** Starts the calls waiting for a connection while there are connections free. */
  private fillConnections(runtime: NodeRuntime): void {
    while (runtime.connections !== null && runtime.connections.available > 0) {
      const { next } = runtime.connectionQueue?.take() ?? { next: undefined };
      if (next === undefined) {
        return;
      }
      runtime.connections.tryAcquire();
      this.recordConnectionWait(next, runtime);
      next.holdsConnection = true;
      this.beginService(next, runtime);
    }
  }

  /** Makes the next call this step makes, or finishes the step when it has none left. */
  private advance(call: CallRecord): void {
    const classModel = this.pathOf(call.classIndex, call.generation);
    if (classModel === undefined) {
      return;
    }
    const request = this.requests.get(call.requestId);
    if (request !== undefined && !call.abandoned) {
      request.leafCallId = call.id;
    }
    for (;;) {
      const childStep = classModel.children[call.stepIndex]?.[call.nextChild];
      if (childStep === undefined) {
        this.finishCall(call);
        return;
      }
      call.nextChild += 1;
      if (request !== undefined && childStep > request.cutoffStep) {
        continue;
      }
      if (classModel.tree[childStep]?.isAsynchronous === true) {
        // The call goes through a queue: the caller hands the message over and does not wait.
        if (!this.publish(call, childStep)) {
          return;
        }
        continue;
      }
      const propagates = classModel.tree[childStep]?.connection?.propagateDeadline === true;
      if (request?.status !== "active" && propagates) {
        // The deadline has passed and this edge carries it: the call is never made.
        continue;
      }
      this.invokeStep(call.requestId, call.classIndex, childStep, call, 0);
      return;
    }
  }

  private finishCall(call: CallRecord): void {
    this.cancelCallTimeout(call);
    if (!call.abandoned) {
      this.recordEdge(call, true);
    }
    const runtime = this.runtimeOf(call);
    if (runtime !== undefined) {
      this.releaseSlot(call, runtime);
    }
    if (call.abandoned) {
      // The caller stopped waiting for this answer, so it goes nowhere... unless the caller is an
      // orphan itself, which still has to hear back to carry on and give back what it holds.
      const parent = call.parentCallId === null ? undefined : this.calls.get(call.parentCallId);
      if (parent?.abandoned === true) {
        this.scheduler.scheduleAfter(0, { type: "call-return", callId: call.id });
      } else {
        this.calls.delete(call.id);
      }
      return;
    }
    if (call.parentCallId === null) {
      const request = this.requests.get(call.requestId);
      if (request !== undefined) {
        this.completeRequest(request);
      }
      this.calls.delete(call.id);
      return;
    }
    this.scheduler.scheduleAfter(0, { type: "call-return", callId: call.id });
  }

  private onCallReturn(callId: CallId): void {
    const child = this.calls.get(callId);
    if (child === undefined || child.parentCallId === null) {
      return;
    }
    this.calls.delete(callId);
    const parent = this.calls.get(child.parentCallId);
    if (parent !== undefined) {
      this.advance(parent);
    }
  }

  private completeRequest(request: RequestRecord): void {
    if (request.kind === "job") {
      this.requests.delete(request.id);
      this.endJob(request, "completed");
      return;
    }
    if (request.status === "active") {
      this.cancelTimeout(request);
      const tally = this.tallyOf(request);
      tally.completed += 1;
      tally.latency.record(this.clock.now() - request.arrivalMs);
      tally.buckets.record(this.clock.now() - request.arrivalMs);
      this.endTrace(request, "ok");
      this.endOfRequest(request);
    }
    this.requests.delete(request.id);
  }

  private cancelTimeout(request: RequestRecord): void {
    if (request.timeoutHandle !== null) {
      this.scheduler.cancel(request.timeoutHandle);
      request.timeoutHandle = null;
    }
  }

  /**
   * The client gives up. What the request already started keeps running (orphan work), except
   * a call waiting in a queue, which is dropped, and the calls below an edge that propagates the
   * deadline, which are cancelled.
   */
  private onClientTimeout(requestId: RequestId): void {
    const request = this.requests.get(requestId);
    if (request?.status !== "active") {
      return;
    }
    request.status = "timed-out";
    request.timeoutHandle = null;
    this.tallyOf(request).timedOut += 1;
    this.log("warn", null, "request.timeout", "A client gave up waiting for its answer.");
    this.endTrace(request, "timeout");
    this.endOfRequest(request);

    const chain = this.chainOf(request);
    const leaf = chain[0];
    if (leaf?.phase === "waiting-slot" || leaf?.phase === "waiting-connection") {
      const runtime = this.runtimeOf(leaf);
      if (runtime !== undefined) {
        runtime.expired += 1;
      }
      this.cancelCall(leaf);
      this.failCall(leaf, "expired");
      return;
    }

    const classModel = this.classOf(request);
    // The call closest to the client whose edge carries the deadline, and everything below it.
    let top = -1;
    chain.forEach((call, position) => {
      if (classModel.tree[call.stepIndex]?.connection?.propagateDeadline === true) {
        top = position;
      }
    });
    if (top < 0) {
      return;
    }
    for (const call of chain.slice(0, top + 1)) {
      this.cancelCall(call);
    }
    const cancelledTop = chain[top];
    const parent =
      cancelledTop?.parentCallId === null || cancelledTop === undefined
        ? undefined
        : this.calls.get(cancelledTop.parentCallId);
    if (parent === undefined) {
      this.requests.delete(request.id);
    } else {
      this.advance(parent);
    }
  }

  /** The caller gives up on an attempt because the edge timeout ran out. */
  private onCallTimeout(callId: CallId): void {
    const call = this.calls.get(callId);
    if (call === undefined || call.abandoned) {
      return;
    }
    call.timeoutHandle = null;
    const request = this.requests.get(call.requestId);
    const connection = this.pathOf(call.classIndex, call.generation)?.tree[call.stepIndex]
      ?.connection;
    // The attempt and the calls it made, from the deepest one up to the attempt itself.
    const chain = request === undefined ? [call] : this.chainOf(request);
    const position = chain.findIndex((entry) => entry.id === call.id);
    const below = position < 0 ? [call] : chain.slice(0, position + 1);

    if (connection?.propagateDeadline === true) {
      for (const entry of below) {
        this.cancelCall(entry);
      }
    } else {
      for (const entry of below) {
        if (entry.id !== call.id) {
          entry.abandoned = true;
        }
      }
    }
    this.recordEdge(call, false, "timeout");
    this.failAttempt(call, "timeout");
    // Whatever is still running below the caller's back is orphan work from now on.
    call.abandoned = true;
  }

  /** The backoff is over: the caller makes the call again. */
  private onRetryDue(event: RetryDueEvent): void {
    const request = this.requests.get(event.requestId);
    const parent = event.parentCallId === null ? undefined : this.calls.get(event.parentCallId);
    if (event.parentCallId !== null && parent === undefined) {
      return;
    }
    if (request?.status !== "active") {
      // The client gave up while the caller was waiting to retry: nobody wants the answer.
      if (parent !== undefined) {
        this.cancelCall(parent);
        this.failCall(parent, "expired");
      } else if (request !== undefined) {
        this.requests.delete(request.id);
      }
      return;
    }
    this.invokeStep(request.id, request.classIndex, event.stepIndex, parent ?? null, event.attempt);
  }

  /** The calls of a request that are still wanted, from the deepest one up to the first. */
  private chainOf(request: RequestRecord): CallRecord[] {
    const chain: CallRecord[] = [];
    let current = request.leafCallId === null ? undefined : this.calls.get(request.leafCallId);
    while (current !== undefined) {
      chain.push(current);
      current = current.parentCallId === null ? undefined : this.calls.get(current.parentCallId);
    }
    return chain;
  }

  private cancelCallTimeout(call: CallRecord): void {
    if (call.timeoutHandle !== null) {
      this.scheduler.cancel(call.timeoutHandle);
      call.timeoutHandle = null;
    }
  }

  /** Stops one call and gives back everything it holds. */
  private cancelCall(call: CallRecord): void {
    const runtime = this.runtimeOf(call);
    this.cancelCallTimeout(call);
    if (call.handle !== null) {
      this.scheduler.cancel(call.handle);
      call.handle = null;
    }
    if (call.holdHandle !== null) {
      this.scheduler.cancel(call.holdHandle);
      call.holdHandle = null;
    }
    if (runtime !== undefined) {
      switch (call.phase) {
        case "waiting-slot":
          runtime.slotQueue?.remove(call.id);
          break;
        case "waiting-connection":
          runtime.connectionQueue?.remove(call.id);
          break;
        case "waiting-cpu":
          runtime.cpu?.waiting.remove(call.id);
          break;
        case "computing":
        case "in-flight":
        case "waiting-children":
          break;
        default:
          assertNever(call.phase);
      }
      if (call.hostCpuTask) {
        call.hostCpuTask = false;
        runtime.host?.cpu.cancel(call.id);
      }
      if (call.cpuHeld) {
        call.cpuHeld = false;
        this.releaseCpu(runtime);
      }
      if (call.diskTask) {
        call.diskTask = false;
        (runtime.host?.disk ?? runtime.disk)?.cancel(call.id);
      }
      this.releaseConnection(call, runtime);
      this.releaseSlot(call, runtime);
    }
    if (call.blockedOn !== null) {
      this.channels.get(call.blockedOn)?.blocked.delete(call.id);
      call.blockedOn = null;
    }
    this.calls.delete(call.id);
  }

  /**
   * A call ended in error, and it has already been taken out. A live call is retried when its
   * edge allows it; otherwise the error goes back to the caller, which gives up what it holds
   * and fails in turn, up to the client.
   */
  private failCall(call: CallRecord, reason: FailureReason): void {
    if (!call.abandoned) {
      this.recordEdge(
        call,
        false,
        reason === "rejected" ? "rejected" : reason === "timeout" ? "timeout" : "failed",
      );
      if (this.logBuffer !== null) {
        const nodeId = this.stepOf(call)?.nodeId ?? null;
        this.log(
          reason === "rejected" ? "warn" : "error",
          nodeId,
          `call.${reason}`,
          `A call to ${nodeId ?? "a node"} ended in error (${reason}).`,
        );
      }
    }
    if (call.abandoned) {
      // An orphan: what goes wrong inside it concerns nobody outside it.
      const parent = call.parentCallId === null ? undefined : this.calls.get(call.parentCallId);
      if (parent?.abandoned === true) {
        this.cancelCall(parent);
        this.failCall(parent, reason);
      }
      return;
    }
    this.failAttempt(call, reason);
  }

  private failAttempt(call: CallRecord, reason: FailureReason): void {
    const request = this.requests.get(call.requestId);
    const parent = call.parentCallId === null ? undefined : this.calls.get(call.parentCallId);
    const connection = this.pathOf(call.classIndex, call.generation)?.tree[call.stepIndex]
      ?.connection;

    if (
      request?.status === "active" &&
      connection !== undefined &&
      connection !== null &&
      call.attempt < connection.maxRetries
    ) {
      this.tallyOf(request).retries += 1;
      if (this.logBuffer !== null) {
        this.log(
          "info",
          this.stepOf(call)?.nodeId ?? null,
          "call.retry",
          `Attempt ${String(call.attempt + 2)} of a call to ${this.stepOf(call)?.nodeId ?? "a node"} after ${reason}.`,
        );
      }
      request.leafCallId = parent?.id ?? null;
      this.scheduler.scheduleAfter(this.retryDelayMs(call, connection), {
        type: "retry-due",
        requestId: request.id,
        parentCallId: parent?.id ?? null,
        stepIndex: call.stepIndex,
        attempt: call.attempt + 1,
      });
      return;
    }
    if (parent !== undefined) {
      this.cancelCall(parent);
      this.failCall(parent, reason);
      return;
    }
    if (request?.kind === "job") {
      this.requests.delete(request.id);
      this.endJob(request, "failed");
      return;
    }
    if (request !== undefined) {
      if (request.status === "active") {
        const tally = this.tallyOf(request);
        if (reason === "rejected") {
          tally.rejected += 1;
        } else {
          tally.failed += 1;
        }
        this.endOfRequest(request);
      }
      this.endTrace(
        request,
        reason === "rejected" ? "rejected" : reason === "timeout" ? "timeout" : "failed",
      );
      this.cancelTimeout(request);
      this.requests.delete(request.id);
    }
  }

  /** How long the caller waits before attempt number `call.attempt + 1`. */
  private retryDelayMs(call: CallRecord, connection: EdgeConnection): number {
    const backoffMs =
      connection.retryBackoff === "none"
        ? 0
        : connection.retryBackoff === "fixed"
          ? connection.retryBackoffBaseMs
          : connection.retryBackoffBaseMs * 2 ** call.attempt;
    if (backoffMs === 0 || connection.retryJitterRatio === 0) {
      return backoffMs;
    }
    const path = this.pathOf(call.classIndex, call.generation);
    // The stream is named by the class and the component (and which call to it, when a path
    // calls the same one twice), not by the position of the step: a path that gains a step in
    // front keeps the draws of the steps it already had.
    const nodeId = path?.steps[call.stepIndex]?.nodeId ?? "";
    const occurrence =
      path?.steps.slice(0, call.stepIndex).filter((step) => step.nodeId === nodeId).length ?? 0;
    const stream = this.streams.stream(`retry:${path?.id ?? ""}:${nodeId}:${String(occurrence)}`);
    return backoffMs * (1 - connection.retryJitterRatio * stream.nextFloat());
  }

  private runtimeOf(call: CallRecord): NodeRuntime | undefined {
    const nodeId = this.stepOf(call)?.nodeId;
    if (nodeId === undefined) {
      return undefined;
    }
    return this.replicaGroups.get(nodeId)?.[call.replica] ?? this.runtimes.get(nodeId);
  }

  /** Every runtime of a node: its replicas when it is balanced replica by replica. */
  private instancesOf(nodeId: string): NodeRuntime[] {
    const group = this.replicaGroups.get(nodeId);
    if (group !== undefined) {
      return group;
    }
    const runtime = this.runtimes.get(nodeId);
    return runtime === undefined ? [] : [runtime];
  }

  /**
   * A node with replicas behind a load balancer whose strategy is modeled stops being one pool:
   * each replica gets its own cores, slots and waiting room, and the balancer chooses.
   */
  private splitBalancedNodes(only?: ReadonlySet<string>): void {
    for (const node of this.model.input.nodes) {
      if (only !== undefined && !only.has(node.id)) {
        continue;
      }
      if ((node.kind !== "application-server" && node.kind !== "worker") || node.replicas < 2) {
        continue;
      }
      const consumesMessages =
        node.kind === "worker" &&
        this.model.classes.some((requestClass) =>
          requestClass.tree.some(
            (step) => step.isAsynchronous && requestClass.steps[step.index]?.nodeId === node.id,
          ),
        );
      const balanced =
        consumesMessages ||
        this.model.classes.some((requestClass) =>
          requestClass.tree.some((step) => {
            const balancer = this.balancerOf(step.loadBalancerIds);
            const modeled =
              requestClass.steps[step.index]?.nodeId === node.id &&
              balancer !== undefined &&
              isModeledStrategy(balancer.strategy);
            if (modeled && !this.groupBalancers.has(node.id)) {
              this.groupBalancers.set(node.id, balancer);
            }
            return modeled;
          }),
        );
      if (!balanced) {
        continue;
      }
      const view = replicaView(node);
      const group = Array.from({ length: node.replicas }, () =>
        createNodeRuntime(
          view,
          this.clock,
          this.streams,
          this.hosts,
          this.warmCaches,
          this.connectionQueueCapacity,
        ),
      );
      this.replicaGroups.set(node.id, group);
    }
  }

  /** The load balancer that decides, among those a route crosses: the last one, nearest the node. */
  private balancerOf(loadBalancerIds: readonly string[]) {
    const node = this.model.nodesById.get(loadBalancerIds.at(-1) ?? "");
    return node?.kind === "load-balancer" ? node : undefined;
  }

  /**
   * The weight of a replica: the option when given, otherwise the weights on the connection from
   * the balancer to the node (the project's own), and 1 when there is none.
   */
  private weightOf(balancerId: string | undefined, nodeId: string, index: number): number {
    if (balancerId === undefined) {
      return 1;
    }
    const override = this.replicaWeights[balancerId];
    if (override !== undefined) {
      return override[index] ?? 1;
    }
    const key = `${balancerId}->${nodeId}`;
    let weights = this.edgeWeights.get(key);
    if (weights === undefined) {
      weights =
        this.model.input.edges.find(
          (candidate) => candidate.sourceNodeId === balancerId && candidate.targetNodeId === nodeId,
        )?.connection.replicaWeights ?? [];
      this.edgeWeights.set(key, weights);
    }
    return weights[index] ?? 1;
  }

  /** Chooses the replica that receives the call, when the node is balanced replica by replica. */
  private chooseReplica(call: CallRecord): boolean {
    if (call.preselected) {
      return true;
    }
    const nodeId = this.stepOf(call)?.nodeId;
    const group = nodeId === undefined ? undefined : this.replicaGroups.get(nodeId);
    if (nodeId === undefined || group === undefined) {
      return true;
    }
    const balancer = this.balancerOf(
      this.pathOf(call.classIndex, call.generation)?.tree[call.stepIndex]?.loadBalancerIds ?? [],
    );
    const key = `${balancer?.id ?? "direct"}->${nodeId}`;
    let selector = this.selectors.get(key);
    if (selector === undefined) {
      selector = createReplicaSelector(balancer?.strategy ?? "round-robin", group.length);
      this.selectors.set(key, selector);
    }
    const candidates = group
      .map((replica, index) => ({ replica, index }))
      .filter(({ replica }) => replica.routable && !replica.retired)
      .map(({ replica, index }) => ({
        index,
        weight: this.weightOf(balancer?.id, nodeId, index),
        load: (replica.slots?.inUse ?? 0) + (replica.slotQueue?.length ?? 0),
      }));
    const chosen = selector.select(candidates);
    call.replica = chosen ?? 0;
    return chosen !== undefined;
  }

  private classOf(request: RequestRecord): ClassModel {
    const requestClass = this.pathOf(request.classIndex, request.generation);
    if (requestClass === undefined) {
      throw new RangeError(`There is no request class ${String(request.classIndex)}.`);
    }
    return requestClass;
  }

  private stepOf(call: CallRecord) {
    return this.pathOf(call.classIndex, call.generation)?.steps[call.stepIndex];
  }

  /** The path of a class in one version of the architecture. */
  private pathOf(classIndex: number, generation: number): ClassModel | undefined {
    return this.generations[generation]?.classes[classIndex];
  }

  /** The tally a request counts in: its class's, or a discarded one if it came during the warm-up. */
  private tallyOf(request: RequestRecord): ClassTally {
    return request.measured ? this.tally(request.classIndex) : this.discardedTally;
  }

  private tally(classIndex: number): ClassTally {
    const tally = this.tallies[classIndex];
    if (tally === undefined) {
      throw new RangeError(`There is no request class ${String(classIndex)}.`);
    }
    return tally;
  }

  private buildResult(): DiscreteEventResult {
    const { workload } = this.model.input;
    const workloadSeconds = (workload.durationMs - this.warmupMs) / MILLISECONDS_PER_SECOND;
    // The time the figures are about: what each node had is divided by it, so that a replica that
    // was there for part of it counts for that part.
    const measuredMs = Math.max(this.clock.now() - this.measuredFromMs, Number.EPSILON);
    const arrivedTotal = this.tallies.reduce((sum, tally) => sum + tally.arrived, 0);

    const nodes = this.model.input.nodes.map((node): DiscreteEventNodeMetrics => {
      const instances = this.instancesOf(node.id);
      const runtime = instances[0];
      const total = (pick: (instance: NodeRuntime) => number): number =>
        instances.reduce((sum, instance) => sum + pick(instance), 0);
      const resources: ResourceUsage[] = [];
      const cpus = instances.flatMap((instance) => (instance.cpu === null ? [] : [instance.cpu]));
      if (cpus.length > 0) {
        resources.push(
          createResourceUsage(
            "cpu",
            cpus.reduce((sum, cpu) => sum + cpu.pool.busyIntegralMs() * cpu.speed, 0) / measuredMs,
            boundedCapacity(cpus.reduce((sum, cpu) => sum + cpu.coreIntegralMs(), 0) / measuredMs),
            "cores",
          ),
        );
      }
      const slotPools = instances.flatMap((instance) =>
        instance.slots === null ? [] : [instance.slots],
      );
      if (slotPools.length > 0) {
        resources.push(
          createResourceUsage(
            "concurrency",
            slotPools.reduce((sum, pool) => sum + pool.busyIntegralMs(), 0) / measuredMs,
            boundedCapacity(
              slotPools.reduce((sum, pool) => sum + pool.capacityIntegralMs(), 0) / measuredMs,
            ),
            "slots",
          ),
        );
      }
      if (runtime?.connections !== null && runtime?.connections !== undefined) {
        resources.push(
          createResourceUsage(
            "connections",
            runtime.connections.meanInUse(),
            boundedCapacity(runtime.connections.meanCapacity()),
            "connections",
          ),
        );
      }
      if (node.kind === "message-queue") {
        const mine = [...this.channels.values()].filter((entry) => entry.queueNodeId === node.id);
        resources.push(
          createResourceUsage(
            "queue",
            mine.reduce((sum, entry) => sum + entry.queue.meanLength(), 0),
            boundedCapacity(node.maxMessages * Math.max(1, mine.length)),
            "messages",
          ),
        );
      }
      const disk = runtime === undefined ? null : (runtime.host?.disk ?? runtime.disk);
      if (disk !== null && runtime !== undefined && runtime.diskIops > 0) {
        resources.push(
          createResourceUsage(
            "disk-iops",
            disk.utilization() * (runtime.host?.diskIops ?? runtime.diskIops),
            boundedCapacity(runtime.host?.diskIops ?? runtime.diskIops),
            "IOPS",
          ),
        );
      }
      const queues = instances.flatMap((instance) =>
        instance.slotQueue === null ? [] : [instance.slotQueue],
      );
      const queueCapacity = queues.reduce((sum, queue) => sum + queue.capacity, 0);
      if (queues.length > 0 && queueCapacity > 0) {
        resources.push(
          createResourceUsage(
            "queue",
            queues.reduce((sum, queue) => sum + queue.meanLength(), 0),
            boundedCapacity(queueCapacity),
            "requests",
          ),
        );
      }
      const host = this.hosts.get(node.id);
      if (node.kind === "physical-server" && host !== undefined) {
        // Tasks running at once, against the cores: above 1 the nested nodes slow each other.
        resources.push(
          createResourceUsage(
            "cpu",
            host.cpu.meanRunning(),
            boundedCapacity(host.cpu.capacity),
            "cores",
          ),
        );
        resources.push(
          createResourceUsage(
            "disk-iops",
            host.disk.utilization() * host.diskIops,
            boundedCapacity(host.diskIops),
            "IOPS",
          ),
        );
        const memory = calculateMemoryCapacity(node);
        if (memory !== null) {
          resources.push(
            createResourceUsage(
              "memory",
              calculateHostMemoryDemand(node.id, this.model.input.nodes),
              memory,
              "bytes",
            ),
          );
        }
      }
      return {
        nodeId: node.id,
        arrivalRatePerSecond:
          (total((instance) => instance.arrivals) -
            (this.warmupBaseline.get(node.id)?.arrivals ?? 0)) /
          workloadSeconds,
        resources,
        ...summarizeNodeStatus(resources),
        arrivals:
          total((instance) => instance.arrivals) -
          (this.warmupBaseline.get(node.id)?.arrivals ?? 0),
        rejections:
          total((instance) => instance.rejections) -
          (this.warmupBaseline.get(node.id)?.rejections ?? 0),
        replicas:
          instances.length > 1
            ? instances.map((instance, index) => ({
                index,
                arrivals: instance.arrivals,
                rejections: instance.rejections,
                refusals: instance.refusals,
              }))
            : [],
        meanConnectionWaitMs:
          runtime === undefined || runtime.connectionWaits === 0
            ? 0
            : runtime.connectionWaitTotalMs / runtime.connectionWaits,
        queries: [...(runtime?.queryStats ?? [])].map(([queryType, stats]) => ({
          queryType,
          count: stats.count,
          meanTimeMs: stats.totalMs / stats.count,
        })),
        cacheLookups: runtime?.cache?.lookups ?? 0,
        cacheHits: runtime?.cache?.hits ?? 0,
        cacheExpirations: runtime?.cache?.expirations ?? 0,
        cacheEvictions: runtime?.cache?.evictions ?? 0,
        cacheOccupancyItems: runtime?.cache?.occupancyItems(this.clock.now()) ?? 0,
        cacheCapacityItems: runtime?.cache?.capacityItems ?? 0,
        downtimeMs:
          total(
            (instance) =>
              instance.downtimeMs +
              (instance.downDepth > 0 ? this.clock.now() - instance.downSinceMs : 0),
          ) / Math.max(1, instances.length),
        refusals: total((instance) => instance.refusals),
        expired: total((instance) => instance.expired),
        wastedCpuMs: total((instance) => instance.wastedCpuMs),
        meanQueueLength: queues.reduce((sum, queue) => sum + queue.meanLength(), 0),
        peakQueueLength: queues.reduce((sum, queue) => sum + queue.peakLength, 0),
      };
    });

    const classes = this.model.classes.map((requestClass): DiscreteEventClassMetrics => {
      const tally = this.tally(requestClass.index);
      return {
        requestClassId: requestClass.id,
        arrivalRatePerSecond: tally.arrived / workloadSeconds,
        arrived: tally.arrived,
        completed: tally.completed,
        rejected: tally.rejected,
        timedOut: tally.timedOut,
        failed: tally.failed,
        retries: tally.retries,
        meanLatencyMs: tally.latency.mean(),
        p50LatencyMs: tally.latency.percentile(0.5),
        p95LatencyMs: tally.latency.percentile(0.95),
        p99LatencyMs: tally.latency.percentile(0.99),
        maxLatencyMs: tally.latency.max,
        latencyBuckets: tally.buckets.data(),
      };
    });

    const asyncPaths = [...this.channels.values()].map((channel): DiscreteEventAsyncMetrics => {
      channel.expired += channel.queue.purgeExpired().length;
      return {
        queueNodeId: channel.queueNodeId,
        workerNodeId: channel.workerNodeId,
        published: channel.published,
        started: channel.started,
        completed: channel.completed,
        failed: channel.failed,
        expired: channel.expired,
        rejected: channel.rejected,
        backlogAtEnd: channel.queue.length,
        meanBacklog: channel.queue.meanLength(),
        peakBacklog: channel.queue.peakLength,
        meanWaitMs: channel.waitMs.mean(),
        p95WaitMs: channel.waitMs.percentile(0.95),
        blockedPublishes: channel.blockedPublishes,
        peakBlocked: channel.peakBlocked,
        meanBlockedMs: channel.blockedMs.mean(),
        meanSojournMs: channel.sojournMs.mean(),
        p95SojournMs: channel.sojournMs.percentile(0.95),
      };
    });

    return {
      engine: DES_ENGINE_INFO,
      kind: "discrete-event",
      seed: this.model.input.seed,
      operatingRatePerSecond: arrivedTotal / workloadSeconds,
      simulatedDurationMs: this.clock.now(),
      eventsProcessed: this.scheduler.dispatchedCount,
      truncated: this.scheduler.pendingCount > 0,
      cancelled: this.cancelled,
      nodes,
      classes,
      asyncPaths,
      bottleneck: detectBottleneck(nodes),
    };
  }
}

/** Whether a class has the same path in two versions of the architecture. */
function samePath(left: ClassModel, right: ClassModel | undefined): boolean {
  const rightSteps = right?.steps ?? [];
  if (rightSteps.length !== left.steps.length) {
    return false;
  }
  return left.steps.every((step, index) => {
    const other = rightSteps[index];
    if (other === undefined) {
      return false;
    }
    return (
      step.nodeId === other.nodeId &&
      step.cpuTimeMs === other.cpuTimeMs &&
      step.diskIops === other.diskIops &&
      step.connectionHoldTimeMs === other.connectionHoldTimeMs &&
      step.queryType === other.queryType
    );
  });
}

/** A replica that was taken away and has nothing left to serve. */
function isRetiredAndIdle(instance: NodeRuntime): boolean {
  return (
    instance.retired &&
    (instance.slots?.inUse ?? 0) === 0 &&
    (instance.slotQueue?.length ?? 0) === 0 &&
    (instance.cpu?.pool.inUse ?? 0) === 0
  );
}
