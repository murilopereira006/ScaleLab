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
import type { SimulationModel } from "../model/simulation-model";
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
    };
    this.nextRequestId += 1;
    this.requests.set(request.id, request);
    this.tally(classIndex).arrived += 1;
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
    };
    this.nextCallId += 1;
    this.calls.set(call.id, call);
    // The edge adds its one-way latency once per call, as in the analytical model.
    const latencyMs = this.model.classes[request.classIndex]?.tree[stepIndex]?.routeLatencyMs ?? 0;
    this.scheduler.scheduleAfter(latencyMs, { type: "call-arrive", callId: call.id });
  }

  private onCallArrive(callId: CallId): void {
    const call = this.calls.get(callId);
    const runtime = call === undefined ? undefined : this.runtimeOf(call);
    if (call === undefined || runtime === undefined) {
      return;
    }
    runtime.arrivals += 1;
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
    if (runtime.slotQueue?.offer(call.id, call) === "queued") {
      return;
    }
    this.rejectCall(call, runtime);
  }

  /** The call has what it needs at the node: it asks for CPU, or just takes its time. */
  private beginService(call: CallRecord, runtime: NodeRuntime): void {
    if (runtime.cpu === null) {
      this.scheduler.scheduleAfter(this.drawServiceMs(call, runtime), {
        type: "cpu-complete",
        callId: call.id,
      });
      return;
    }
    if (runtime.cpu.pool.tryAcquire()) {
      this.startCpu(call, runtime);
    } else {
      runtime.cpu.waiting.offer(call.id, call);
    }
  }

  private startCpu(call: CallRecord, runtime: NodeRuntime): void {
    const cpu = runtime.cpu;
    if (cpu === null) {
      return;
    }
    this.scheduler.scheduleAfter(cpu.durationMs(this.drawServiceMs(call, runtime)), {
      type: "cpu-complete",
      callId: call.id,
    });
  }

  private drawServiceMs(call: CallRecord, runtime: NodeRuntime): number {
    const workMs = this.stepOf(call)?.cpuTimeMs ?? 0;
    return sampleServiceTime(this.serviceTime, workMs, runtime.stream);
  }

  private onCpuComplete(callId: CallId): void {
    const call = this.calls.get(callId);
    const runtime = call === undefined ? undefined : this.runtimeOf(call);
    if (call === undefined || runtime === undefined) {
      return;
    }
    if (runtime.cpu !== null) {
      runtime.cpu.pool.release();
      const { next } = runtime.cpu.waiting.take();
      if (next !== undefined && runtime.cpu.pool.tryAcquire()) {
        this.startCpu(next, runtime);
      }
    }
    // The call is not computing any more, but it keeps its slot while the calls it made are
    // still running: a caller waits for its dependencies without using CPU, yet it is not free.
    this.advance(call);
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
    const request = this.requests.get(call.requestId);
    const childStep = classModel?.children[call.stepIndex]?.[call.nextChild];
    if (request === undefined) {
      return;
    }
    if (childStep === undefined) {
      this.finishCall(call, request);
      return;
    }
    call.nextChild += 1;
    this.invokeStep(request, childStep, call.id);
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
    const tally = this.tally(request.classIndex);
    tally.completed += 1;
    tally.latency.record(this.clock.now() - request.arrivalMs);
    this.requests.delete(request.id);
  }

  /**
   * A full queue turns the call away (503). The failure travels back up the chain of callers:
   * each of them gives up its slot, and the request fails.
   */
  private rejectCall(call: CallRecord, runtime: NodeRuntime): void {
    runtime.rejections += 1;
    this.tally(call.classIndex).rejected += 1;
    this.requests.delete(call.requestId);
    let current: CallRecord | undefined = call;
    while (current !== undefined) {
      const owner = this.runtimeOf(current);
      if (owner !== undefined) {
        this.releaseSlot(current, owner);
      }
      this.calls.delete(current.id);
      current = current.parentCallId === null ? undefined : this.calls.get(current.parentCallId);
    }
  }

  private runtimeOf(call: CallRecord): NodeRuntime | undefined {
    const nodeId = this.stepOf(call)?.nodeId;
    return nodeId === undefined ? undefined : this.runtimes.get(nodeId);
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
