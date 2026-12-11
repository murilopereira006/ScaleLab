import {
  RandomStreams,
  assertNever,
  boundedCapacity,
  calculateCpuCapacity,
  calculateHostMemoryDemand,
  calculateMemoryCapacity,
  createResourceUsage,
  detectBottleneck,
  summarizeNodeStatus,
  type EdgeConnection,
  type ResourceUsage,
} from "@scalelab/simulation-core";
import { VirtualClock } from "../clock/virtual-clock";
import type {
  CallId,
  RequestId,
  RetryDueEvent,
  SimulationEvent,
} from "../events/simulation-events";
import { LatencyHistogram } from "../metrics/latency-histogram";
import type { ClassModel, SimulationModel } from "../model/simulation-model";
import type { CallRecord, RequestRecord } from "../runtime/records";
import { ProcessorSharingPool } from "../host/processor-sharing-pool";
import type { HostRuntime } from "../runtime/host-runtime";
import { createNodeRuntime, type NodeRuntime } from "../runtime/node-runtime";
import { EventScheduler } from "../scheduler/event-scheduler";
import {
  DEFAULT_SERVICE_TIME_DISTRIBUTION,
  sampleServiceTime,
  type ServiceTimeDistribution,
} from "../service/service-time";
import { createArrivalSources, type ArrivalSource } from "../sources/arrival-sources";
import type {
  DiscreteEventClassMetrics,
  DiscreteEventNodeMetrics,
  DiscreteEventResult,
} from "./discrete-event-result";
import { DES_ENGINE_INFO } from "./engine-info";

const MILLISECONDS_PER_SECOND = 1000;

export interface SimulationOptions {
  readonly serviceTime?: ServiceTimeDistribution;
  /** The run fails once it would process more events than this. */
  readonly maxEvents?: number;
  /** Whether caches begin empty (`cold`, the default) or already holding what they will hold. */
  readonly cacheStart?: "cold" | "warm";
  /** The run fails if one class would have more arrivals than this. */
  readonly maxArrivalsPerClass?: number;
}

/** Why a call ended in error. */
type FailureReason = "rejected" | "timeout" | "expired";

interface ClassTally {
  arrived: number;
  completed: number;
  rejected: number;
  timedOut: number;
  failed: number;
  retries: number;
  readonly latency: LatencyHistogram;
}

/** One run of a model: owns the clock, the queues and everything that changes. */
export class Simulation {
  private readonly clock = new VirtualClock();
  private readonly scheduler: EventScheduler;
  private readonly streams: RandomStreams;
  private readonly serviceTime: ServiceTimeDistribution;
  private readonly sources: ArrivalSource[];
  private readonly warmCaches: boolean;
  private readonly hosts = new Map<string, HostRuntime>();
  private readonly runtimes = new Map<string, NodeRuntime>();
  private readonly requests = new Map<RequestId, RequestRecord>();
  private readonly calls = new Map<CallId, CallRecord>();
  private readonly tallies: ClassTally[];
  private nextRequestId = 0;
  private nextCallId = 0;

  constructor(
    private readonly model: SimulationModel,
    options: SimulationOptions = {},
  ) {
    this.warmCaches = options.cacheStart === "warm";
    this.streams = new RandomStreams(model.input.seed);
    this.serviceTime = options.serviceTime ?? DEFAULT_SERVICE_TIME_DISTRIBUTION;
    this.scheduler = new EventScheduler(
      options.maxEvents === undefined
        ? { clock: this.clock }
        : { clock: this.clock, maxEvents: options.maxEvents },
    );
    for (const node of model.input.nodes) {
      const cores = calculateCpuCapacity(node);
      if (node.kind === "physical-server" && cores?.kind === "bounded") {
        this.hosts.set(node.id, this.createHost(node.id, cores.value));
      }
    }
    for (const node of model.input.nodes) {
      this.runtimes.set(
        node.id,
        createNodeRuntime(node, this.clock, this.streams, this.hosts, this.warmCaches),
      );
    }
    this.tallies = model.classes.map(() => ({
      arrived: 0,
      completed: 0,
      rejected: 0,
      timedOut: 0,
      failed: 0,
      retries: 0,
      latency: new LatencyHistogram(),
    }));
    this.sources = createArrivalSources(model, this.streams, options.maxArrivalsPerClass);
  }

  /** Runs until every request has finished and reports what happened. */
  run(): DiscreteEventResult {
    this.sources.forEach((source, sourceIndex) => {
      const first = source.timesMs[0];
      if (first !== undefined) {
        this.scheduler.scheduleAt(first, { type: "request-arrival", sourceIndex });
      }
    });
    this.scheduler.run((event) => {
      this.handle(event);
    });
    return this.buildResult();
  }

  /** The shared CPU of a physical server: processor sharing, woken through the scheduler. */
  private createHost(hostId: string, cores: number): HostRuntime {
    return {
      hostId,
      cpu: new ProcessorSharingPool(cores, this.clock, {
        scheduleWakeUp: (delayMs) =>
          this.scheduler.scheduleAfter(delayMs, { type: "host-complete", hostId }),
        cancelWakeUp: (token) => {
          this.scheduler.cancel(token);
        },
        onComplete: (callId) => {
          this.onCpuComplete(callId);
        },
      }),
    };
  }

  private handle(event: SimulationEvent): void {
    switch (event.type) {
      case "request-arrival":
        this.onRequestArrival(event.sourceIndex);
        return;
      case "call-arrive":
        this.onCallArrive(event.callId);
        return;
      case "cpu-complete":
        this.onCpuComplete(event.callId);
        return;
      case "host-complete":
        this.hosts.get(event.hostId)?.cpu.wake();
        return;
      case "hold-complete":
        // Nothing holds a resource for a fixed time yet (connection pools come later).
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

  private onRequestArrival(sourceIndex: number): void {
    const source = this.sources[sourceIndex];
    if (source === undefined) {
      return;
    }
    const classIndex = source.classIndex;
    source.cursor += 1;
    const next = source.timesMs[source.cursor];
    if (next !== undefined) {
      this.scheduler.scheduleAt(next, { type: "request-arrival", sourceIndex });
    }

    const request: RequestRecord = {
      id: this.nextRequestId,
      classIndex,
      arrivalMs: this.clock.now(),
      status: "active",
      timeoutHandle: null,
      leafCallId: null,
      cutoffStep: Number.POSITIVE_INFINITY,
    };
    this.nextRequestId += 1;
    this.requests.set(request.id, request);
    this.tally(classIndex).arrived += 1;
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
  ): void {
    const call: CallRecord = {
      id: this.nextCallId,
      requestId,
      classIndex,
      stepIndex,
      parentCallId: parent?.id ?? null,
      nextChild: 0,
      holdsSlot: false,
      attempt,
      abandoned: parent?.abandoned ?? false,
      timeoutHandle: null,
      phase: "in-flight",
      handle: null,
      workMs: 0,
    };
    this.nextCallId += 1;
    this.calls.set(call.id, call);
    const request = this.requests.get(requestId);
    if (request !== undefined && !call.abandoned) {
      request.leafCallId = call.id;
    }
    const step = this.model.classes[classIndex]?.tree[stepIndex];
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
    const runtime = call === undefined ? undefined : this.runtimeOf(call);
    if (call === undefined || runtime === undefined) {
      return;
    }
    const request = this.requests.get(call.requestId);
    call.handle = null;
    runtime.arrivals += 1;
    runtime.cache?.recordLookup(this.clock.now());
    // Load balancers are transparent: they add latency (above) and see the traffic that crosses.
    const crossed = this.model.classes[call.classIndex]?.tree[call.stepIndex]?.loadBalancerIds;
    for (const loadBalancerId of crossed ?? []) {
      const balancer = this.runtimes.get(loadBalancerId);
      if (balancer !== undefined) {
        balancer.arrivals += 1;
      }
    }

    if (runtime.slots === null) {
      this.beginService(call, runtime);
      return;
    }
    if (runtime.slots.tryAcquire()) {
      call.holdsSlot = true;
      this.beginService(call, runtime);
      return;
    }
    if (request?.status !== "active" || call.abandoned) {
      // Nobody is waiting for the answer any more, so it does not take a place in the queue.
      runtime.expired += 1;
      this.cancelCall(call);
      this.failCall(call, "expired");
      return;
    }
    if (runtime.slotQueue?.offer(call.id, call) === "queued") {
      call.phase = "waiting-slot";
      return;
    }
    runtime.rejections += 1;
    this.cancelCall(call);
    this.failCall(call, "rejected");
  }

  /** The call has what it needs at the node: it asks for CPU, or just takes its time. */
  private beginService(call: CallRecord, runtime: NodeRuntime): void {
    if (runtime.cpu === null) {
      call.workMs = this.drawWorkMs(call, runtime);
      this.runWork(call, runtime, call.workMs);
      return;
    }
    if (runtime.cpu.pool.tryAcquire()) {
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

  private onCpuComplete(callId: CallId): void {
    const call = this.calls.get(callId);
    const runtime = call === undefined ? undefined : this.runtimeOf(call);
    if (call === undefined || runtime === undefined) {
      return;
    }
    call.handle = null;
    this.releaseCpu(runtime);
    if (call.abandoned || this.requests.get(call.requestId)?.status !== "active") {
      runtime.wastedCpuMs += call.workMs;
    }
    this.lookUp(call, runtime);
    // The call is not computing any more, but it keeps its slot while the calls it made are
    // still running: a caller waits for its dependencies without using CPU, yet it is not free.
    call.phase = "waiting-children";
    this.advance(call);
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
    }
  }

  /** Gives a core back and puts the call that waited longest on it. */
  private releaseCpu(runtime: NodeRuntime): void {
    if (runtime.cpu === null) {
      return;
    }
    runtime.cpu.pool.release();
    const { next } = runtime.cpu.waiting.take();
    if (next !== undefined && runtime.cpu.pool.tryAcquire()) {
      this.startCpu(next, runtime);
    }
  }

  private releaseSlot(call: CallRecord, runtime: NodeRuntime): void {
    if (!call.holdsSlot || runtime.slots === null) {
      return;
    }
    call.holdsSlot = false;
    runtime.slots.release();
    const { next } = runtime.slotQueue?.take() ?? { next: undefined };
    if (next !== undefined && runtime.slots.tryAcquire()) {
      next.holdsSlot = true;
      this.beginService(next, runtime);
    }
  }

  /** Makes the next call this step makes, or finishes the step when it has none left. */
  private advance(call: CallRecord): void {
    const classModel = this.model.classes[call.classIndex];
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
    const runtime = this.runtimeOf(call);
    if (runtime !== undefined) {
      this.releaseSlot(call, runtime);
    }
    if (call.abandoned) {
      // The caller stopped waiting for this answer: the work is done, and that is all.
      this.calls.delete(call.id);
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
    if (request.status === "active") {
      this.cancelTimeout(request);
      const tally = this.tally(request.classIndex);
      tally.completed += 1;
      tally.latency.record(this.clock.now() - request.arrivalMs);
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
    this.tally(request.classIndex).timedOut += 1;

    const chain = this.chainOf(request);
    const leaf = chain[0];
    if (leaf?.phase === "waiting-slot") {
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
    const connection = this.model.classes[call.classIndex]?.tree[call.stepIndex]?.connection;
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
    if (runtime !== undefined) {
      switch (call.phase) {
        case "waiting-slot":
          runtime.slotQueue?.remove(call.id);
          break;
        case "waiting-cpu":
          runtime.cpu?.waiting.remove(call.id);
          break;
        case "computing":
          runtime.host?.cpu.cancel(call.id);
          this.releaseCpu(runtime);
          break;
        case "in-flight":
        case "waiting-children":
          break;
        default:
          assertNever(call.phase);
      }
      this.releaseSlot(call, runtime);
    }
    this.calls.delete(call.id);
  }

  /**
   * A call ended in error, and it has already been taken out. A live call is retried when its
   * edge allows it; otherwise the error goes back to the caller, which gives up what it holds
   * and fails in turn, up to the client.
   */
  private failCall(call: CallRecord, reason: FailureReason): void {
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
    const connection = this.model.classes[call.classIndex]?.tree[call.stepIndex]?.connection;

    if (
      request?.status === "active" &&
      connection !== undefined &&
      connection !== null &&
      call.attempt < connection.maxRetries
    ) {
      this.tally(call.classIndex).retries += 1;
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
    if (request !== undefined) {
      if (request.status === "active") {
        const tally = this.tally(request.classIndex);
        if (reason === "rejected") {
          tally.rejected += 1;
        } else {
          tally.failed += 1;
        }
      }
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
    const classId = this.model.classes[call.classIndex]?.id ?? "";
    const stream = this.streams.stream(`retry:${classId}:${String(call.stepIndex)}`);
    return backoffMs * (1 - connection.retryJitterRatio * stream.nextFloat());
  }

  private runtimeOf(call: CallRecord): NodeRuntime | undefined {
    const nodeId = this.stepOf(call)?.nodeId;
    return nodeId === undefined ? undefined : this.runtimes.get(nodeId);
  }

  private classOf(request: RequestRecord): ClassModel {
    const requestClass = this.model.classes[request.classIndex];
    if (requestClass === undefined) {
      throw new RangeError(`There is no request class ${String(request.classIndex)}.`);
    }
    return requestClass;
  }

  private stepOf(call: CallRecord) {
    return this.model.classes[call.classIndex]?.steps[call.stepIndex];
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
    const workloadSeconds = workload.durationMs / MILLISECONDS_PER_SECOND;
    const arrivedTotal = this.tallies.reduce((sum, tally) => sum + tally.arrived, 0);

    const nodes = this.model.input.nodes.map((node): DiscreteEventNodeMetrics => {
      const runtime = this.runtimes.get(node.id);
      const resources: ResourceUsage[] = [];
      if (runtime?.cpu !== null && runtime?.cpu !== undefined) {
        resources.push(
          createResourceUsage(
            "cpu",
            runtime.cpu.pool.meanInUse() * runtime.cpu.speed,
            boundedCapacity(runtime.cpu.totalCores),
            "cores",
          ),
        );
      }
      if (runtime?.slots !== null && runtime?.slots !== undefined) {
        resources.push(
          createResourceUsage(
            "concurrency",
            runtime.slots.meanInUse(),
            boundedCapacity(runtime.slots.capacity),
            "slots",
          ),
        );
      }
      const queue = runtime?.slotQueue ?? null;
      if (queue !== null && queue.capacity > 0) {
        resources.push(
          createResourceUsage(
            "queue",
            queue.meanLength(),
            boundedCapacity(queue.capacity),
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
        arrivalRatePerSecond: (runtime?.arrivals ?? 0) / workloadSeconds,
        resources,
        ...summarizeNodeStatus(resources),
        arrivals: runtime?.arrivals ?? 0,
        rejections: runtime?.rejections ?? 0,
        cacheLookups: runtime?.cache?.lookups ?? 0,
        cacheHits: runtime?.cache?.hits ?? 0,
        expired: runtime?.expired ?? 0,
        wastedCpuMs: runtime?.wastedCpuMs ?? 0,
        meanQueueLength: queue?.meanLength() ?? 0,
        peakQueueLength: queue?.peakLength ?? 0,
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
      };
    });

    return {
      engine: DES_ENGINE_INFO,
      kind: "discrete-event",
      seed: this.model.input.seed,
      operatingRatePerSecond: arrivedTotal / workloadSeconds,
      simulatedDurationMs: this.clock.now(),
      eventsProcessed: this.scheduler.dispatchedCount,
      nodes,
      classes,
      bottleneck: detectBottleneck(nodes),
    };
  }
}
