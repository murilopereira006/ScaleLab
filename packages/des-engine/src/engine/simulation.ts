import {
  RandomStreams,
  assertNever,
  boundedCapacity,
  createResourceUsage,
  detectBottleneck,
  summarizeNodeStatus,
  type ResourceUsage,
} from "@scalelab/simulation-core";
import { VirtualClock } from "../clock/virtual-clock";
import type { CallId, RequestId, SimulationEvent } from "../events/simulation-events";
import { LatencyHistogram } from "../metrics/latency-histogram";
import type { ClassModel, SimulationModel } from "../model/simulation-model";
import type { CallRecord, RequestRecord } from "../runtime/records";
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
  /** The run fails if one class would have more arrivals than this. */
  readonly maxArrivalsPerClass?: number;
}

interface ClassTally {
  arrived: number;
  completed: number;
  rejected: number;
  timedOut: number;
  readonly latency: LatencyHistogram;
}

/** One run of a model: owns the clock, the queues and everything that changes. */
export class Simulation {
  private readonly clock = new VirtualClock();
  private readonly scheduler: EventScheduler;
  private readonly streams: RandomStreams;
  private readonly serviceTime: ServiceTimeDistribution;
  private readonly sources: ArrivalSource[];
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
    this.streams = new RandomStreams(model.input.seed);
    this.serviceTime = options.serviceTime ?? DEFAULT_SERVICE_TIME_DISTRIBUTION;
    this.scheduler = new EventScheduler(
      options.maxEvents === undefined
        ? { clock: this.clock }
        : { clock: this.clock, maxEvents: options.maxEvents },
    );
    for (const node of model.input.nodes) {
      this.runtimes.set(node.id, createNodeRuntime(node, this.clock, this.streams));
    }
    this.tallies = model.classes.map(() => ({
      arrived: 0,
      completed: 0,
      rejected: 0,
      timedOut: 0,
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
      case "hold-complete":
        // Nothing holds a resource for a fixed time yet (connection pools come later).
        return;
      case "call-return":
        this.onCallReturn(event.callId);
        return;
      case "client-timeout":
        this.onClientTimeout(event.requestId);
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
    };
    this.nextRequestId += 1;
    this.requests.set(request.id, request);
    this.tally(classIndex).arrived += 1;
    request.timeoutHandle = this.scheduler.scheduleAfter(this.classOf(request).clientTimeoutMs, {
      type: "client-timeout",
      requestId: request.id,
    });
    this.invokeStep(request, 0, null);
  }

  /** Starts the call of one step: it reaches its node after the network delay. */
  private invokeStep(request: RequestRecord, stepIndex: number, parentCallId: CallId | null): void {
    const call: CallRecord = {
      id: this.nextCallId,
      requestId: request.id,
      classIndex: request.classIndex,
      stepIndex,
      parentCallId,
      nextChild: 0,
      holdsSlot: false,
      phase: "in-flight",
      handle: null,
      workMs: 0,
    };
    this.nextCallId += 1;
    this.calls.set(call.id, call);
    request.leafCallId = call.id;
    // The edge adds its one-way latency once per call, as in the analytical model.
    const latencyMs = this.classOf(request).tree[stepIndex]?.routeLatencyMs ?? 0;
    call.handle = this.scheduler.scheduleAfter(latencyMs, { type: "call-arrive", callId: call.id });
  }

  private onCallArrive(callId: CallId): void {
    const call = this.calls.get(callId);
    const runtime = call === undefined ? undefined : this.runtimeOf(call);
    const request = call === undefined ? undefined : this.requests.get(call.requestId);
    if (call === undefined || runtime === undefined || request === undefined) {
      return;
    }
    call.handle = null;
    runtime.arrivals += 1;
    // Load balancers are transparent: they add latency (above) and see the traffic that crosses.
    const crossed = this.classOf(request).tree[call.stepIndex]?.loadBalancerIds;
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
    if (request.status === "timed-out") {
      // Nobody is waiting for the answer any more, so it does not take a place in the queue.
      runtime.expired += 1;
      this.abortChain(call);
      return;
    }
    if (runtime.slotQueue?.offer(call.id, call) === "queued") {
      call.phase = "waiting-slot";
      return;
    }
    this.rejectCall(call, runtime);
  }

  /** The call has what it needs at the node: it asks for CPU, or just takes its time. */
  private beginService(call: CallRecord, runtime: NodeRuntime): void {
    if (runtime.cpu === null) {
      call.workMs = this.drawWorkMs(call, runtime);
      call.phase = "computing";
      call.handle = this.scheduler.scheduleAfter(call.workMs, {
        type: "cpu-complete",
        callId: call.id,
      });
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
    call.phase = "computing";
    call.handle = this.scheduler.scheduleAfter(cpu.durationMs(call.workMs), {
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
    if (this.requests.get(call.requestId)?.status === "timed-out") {
      runtime.wastedCpuMs += call.workMs;
    }
    // The call is not computing any more, but it keeps its slot while the calls it made are
    // still running: a caller waits for its dependencies without using CPU, yet it is not free.
    call.phase = "waiting-children";
    this.advance(call);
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
    const request = this.requests.get(call.requestId);
    if (request === undefined) {
      return;
    }
    const classModel = this.classOf(request);
    request.leafCallId = call.id;
    for (;;) {
      const childStep = classModel.children[call.stepIndex]?.[call.nextChild];
      if (childStep === undefined) {
        this.finishCall(call, request);
        return;
      }
      call.nextChild += 1;
      const propagates = classModel.tree[childStep]?.connection?.propagateDeadline === true;
      if (request.status === "timed-out" && propagates) {
        // The deadline has passed and this edge carries it: the call is never made.
        continue;
      }
      this.invokeStep(request, childStep, call.id);
      return;
    }
  }

  private finishCall(call: CallRecord, request: RequestRecord): void {
    const runtime = this.runtimeOf(call);
    if (runtime !== undefined) {
      this.releaseSlot(call, runtime);
    }
    if (call.parentCallId === null) {
      this.completeRequest(request);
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
        runtime.slotQueue?.remove(leaf.id);
        runtime.expired += 1;
      }
      this.abortChain(leaf);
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

  /** The calls of a request that are in progress, from the deepest one up to the first. */
  private chainOf(request: RequestRecord): CallRecord[] {
    const chain: CallRecord[] = [];
    let current = request.leafCallId === null ? undefined : this.calls.get(request.leafCallId);
    while (current !== undefined) {
      chain.push(current);
      current = current.parentCallId === null ? undefined : this.calls.get(current.parentCallId);
    }
    return chain;
  }

  /** Stops one call and gives back everything it holds. */
  private cancelCall(call: CallRecord): void {
    const runtime = this.runtimeOf(call);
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
   * A full queue turns the call away (503). The failure travels back up the chain of callers:
   * each of them gives up its slot, and the request fails.
   */
  private rejectCall(call: CallRecord, runtime: NodeRuntime): void {
    runtime.rejections += 1;
    const request = this.requests.get(call.requestId);
    if (request?.status === "active") {
      this.tally(call.classIndex).rejected += 1;
    }
    this.abortChain(call);
  }

  /** Ends a request that cannot go on: every call from this one up to the first gives up. */
  private abortChain(call: CallRecord): void {
    const request = this.requests.get(call.requestId);
    if (request !== undefined) {
      this.cancelTimeout(request);
      this.requests.delete(request.id);
    }
    let current: CallRecord | undefined = call;
    while (current !== undefined) {
      const parentId: CallId | null = current.parentCallId;
      this.cancelCall(current);
      current = parentId === null ? undefined : this.calls.get(parentId);
    }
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
      return {
        nodeId: node.id,
        arrivalRatePerSecond: (runtime?.arrivals ?? 0) / workloadSeconds,
        resources,
        ...summarizeNodeStatus(resources),
        arrivals: runtime?.arrivals ?? 0,
        rejections: runtime?.rejections ?? 0,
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
