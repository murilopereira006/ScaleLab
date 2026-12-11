import type { Intervention, SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { StreamingController, type StepClock } from "./streaming-controller";
import { DEFAULT_TELEMETRY, type StreamEvent, type StreamRequest } from "./streaming-protocol";
import { StreamingWorkerClient, type StreamWorkerLike } from "./streaming-worker-client";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const connection = {
  protocol: "http",
  latencyMs: 0,
  timeoutMs: null,
  maxRetries: 0,
  retryBackoff: "none",
  retryBackoffBaseMs: 0,
  retryJitterRatio: 0,
  propagateDeadline: false,
} as const;

function input(durationMs = 1000): SimulationInput {
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 8,
        maxConcurrencyPerReplica: 100,
        maxQueueLengthPerReplica: 100,
      },
    ],
    edges: [{ id: "e", sourceNodeId: "client", targetNodeId: "api", connection }],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 1000,
        steps: [{ nodeId: "api" as never, cpuTimeMs: 5, diskIops: 0, connectionHoldTimeMs: 0 }],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 100 },
      durationMs,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 3,
  };
}

/** A clock that does nothing until the test says so, and records how long each wait was. */
class ManualClock implements StepClock {
  readonly delays: number[] = [];
  private nextHandle = 1;
  private readonly callbacks = new Map<number, () => void>();

  schedule(delayMs: number, callback: () => void): number {
    this.delays.push(delayMs);
    const handle = this.nextHandle;
    this.nextHandle += 1;
    this.callbacks.set(handle, callback);
    return handle;
  }

  cancel(handle: number): void {
    this.callbacks.delete(handle);
  }

  /** Each reading is 2 ms after the one before, so that every step takes a known time. */
  private clockMs = 0;
  now(): number {
    this.clockMs += 2;
    return this.clockMs;
  }

  heapBytes(): number | null {
    return 1_000_000;
  }

  get pending(): number {
    return this.callbacks.size;
  }

  /** Runs the next wait. Returns false when nothing was waiting. */
  tick(): boolean {
    const first = [...this.callbacks.entries()][0];
    if (first === undefined) {
      return false;
    }
    this.callbacks.delete(first[0]);
    first[1]();
    return true;
  }

  runAll(): void {
    while (this.tick()) {
      // Each tick schedules the next wait.
    }
  }
}

function setup() {
  const events: StreamEvent[] = [];
  const clock = new ManualClock();
  const controller = new StreamingController((event) => events.push(event), clock);
  return { events, clock, controller };
}

const start = (
  runId = 1,
  options?: Extract<StreamRequest, { type: "start" }>["options"],
): StreamRequest => ({
  type: "start",
  runId,
  input: input(),
  ...(options === undefined ? {} : { options }),
});
const types = (events: readonly StreamEvent[]) => events.map((event) => event.type);
const intervention = (action: object, id = "i1"): Intervention =>
  ({ id, atVirtualTimeMs: 0, action }) as unknown as Intervention;

describe("StreamingController", () => {
  it("streams the steps of a run in order and ends with a summary, not the events", () => {
    const { events, clock, controller } = setup();

    controller.handle(start(1, { stepMs: 250 }));
    clock.runAll();

    const frames = events.filter((event) => event.type === "frame");
    expect(frames).toHaveLength(4);
    expect(types(events)[0]).toBe("started");
    expect(types(events).at(-1)).toBe("state");
    const done = events.find((event) => event.type === "done");
    expect(done?.type === "done" ? done.summary.frameCount : 0).toBe(4);
    // Aggregated data only: a frame is rates and counts per node and class.
    expect(JSON.stringify(frames[0])).not.toMatch(/callId|requestId/);
  });

  it("sends the traces and log lines of the discrete region, once each, as the run goes", () => {
    const { events, clock, controller } = setup();
    const busy = input(4000);
    controller.handle({
      type: "start",
      runId: 1,
      // 8 cores at 20 ms and 450 requests per second: busy enough to be simulated request by request.
      input: {
        ...busy,
        workload: { ...busy.workload, profile: { kind: "constant", requestsPerSecond: 450 } },
        requestClasses: busy.requestClasses.map((requestClass) => ({
          ...requestClass,
          steps: requestClass.steps.map((step) => ({ ...step, cpuTimeMs: 20 })),
        })),
      },
      options: { stepMs: 500, telemetry: { ...DEFAULT_TELEMETRY, traceProbability: 0.5 } },
    });
    clock.runAll();

    const traces = events.flatMap((event) => (event.type === "telemetry" ? event.traces : []));
    expect(traces.length).toBeGreaterThan(20);
    expect(new Set(traces.map((trace) => trace.traceId)).size).toBe(traces.length);
    expect(new Set(traces.map((trace) => trace.sampled))).toEqual(new Set([true]));
    expect(types(events).indexOf("telemetry")).toBeLessThan(types(events).indexOf("done"));
  });

  it("reports what the run cost: steps, virtual and real time, work and memory", () => {
    const { events, clock, controller } = setup();
    controller.handle(start(1, { stepMs: 250 }));
    clock.runAll();

    const reports = events.flatMap((event) =>
      event.type === "diagnostics" ? [event.diagnostics] : [],
    );
    expect(reports.length).toBeGreaterThanOrEqual(4);
    const last = reports.at(-1);
    expect(last?.engine.name).toContain("hybrid");
    expect(last?.stepsRun).toBe(4);
    expect(last?.stepCount).toBe(4);
    expect(last?.virtualMs).toBe(1000);
    expect(last?.heapBytes).toBe(1_000_000);
    // Time spent computing is part of the real time, never more.
    expect(last?.computeMs).toBeGreaterThan(0);
    expect(last?.computeMs).toBeLessThanOrEqual(last?.wallMs ?? 0);
    expect(reports.map((report) => report.stepsRun)).toEqual(
      [...reports.map((report) => report.stepsRun)].sort((a, b) => a - b),
    );
  });

  it("sends no telemetry for a run that is all fluid", () => {
    const { events, clock, controller } = setup();
    controller.handle(start(1, { stepMs: 250 }));
    clock.runAll();
    expect(types(events)).not.toContain("telemetry");
  });

  it("waits as long as the speed says between steps", () => {
    const { clock, controller } = setup();

    controller.handle(start(1, { stepMs: 200, speed: 4 }));
    clock.tick();
    controller.handle({ type: "speed", factor: 0.5 });

    expect(clock.delays).toEqual([50, 50, 400]);
  });

  it("goes as fast as it can at an infinite speed", () => {
    const { clock, controller } = setup();

    controller.handle(start(1, { stepMs: 200, speed: Number.POSITIVE_INFINITY }));

    expect(clock.delays).toEqual([0]);
  });

  it("pauses without losing its place, and carries on", () => {
    const { events, clock, controller } = setup();
    controller.handle(start(1, { stepMs: 250 }));
    clock.tick();

    controller.handle({ type: "pause" });
    expect(clock.pending).toBe(0);
    const framesWhilePaused = events.filter((event) => event.type === "frame").length;
    controller.handle({ type: "resume" });
    clock.runAll();

    expect(framesWhilePaused).toBe(1);
    expect(events.filter((event) => event.type === "frame")).toHaveLength(4);
  });

  it("stops when cancelled, and sends nothing more", () => {
    const { events, clock, controller } = setup();
    controller.handle(start(1, { stepMs: 250 }));
    clock.tick();

    controller.handle({ type: "cancel" });
    clock.runAll();

    expect(events.filter((event) => event.type === "frame")).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ type: "state", state: "cancelled" });
  });

  it("takes an intervention while it goes, and says when it will take effect", () => {
    const { events, clock, controller } = setup();
    controller.handle(start(1, { stepMs: 250 }));
    clock.tick();
    clock.tick();

    controller.handle({
      type: "intervene",
      intervention: intervention({ kind: "fail-node", nodeId: "api" }),
    });
    clock.runAll();

    expect(events.find((event) => event.type === "intervened")).toMatchObject({
      interventionId: "i1",
      effectiveFromMs: 500,
    });
    const done = events.find((event) => event.type === "done");
    expect(
      done?.type === "done" ? done.summary.interventions.map((entry) => entry.id) : [],
    ).toEqual(["i1"]);
    const lastFrame = events.filter((event) => event.type === "frame").at(-1);
    expect(lastFrame?.type === "frame" ? lastFrame.frame.classes[0]?.completed : 1).toBe(0);
  });

  it("rejects an intervention that does not fit, and the run goes on", () => {
    const { events, clock, controller } = setup();
    controller.handle(start(1, { stepMs: 250 }));

    controller.handle({
      type: "intervene",
      intervention: intervention({ kind: "fail-node", nodeId: "ghost" }),
    });
    clock.runAll();

    expect(types(events)).toContain("intervention-rejected");
    expect(types(events)).toContain("done");
  });

  it("rejects an intervention when there is no run", () => {
    const { events, controller } = setup();

    controller.handle({
      type: "intervene",
      intervention: intervention({ kind: "fail-node", nodeId: "api" }),
    });

    expect(types(events)).toEqual(["intervention-rejected"]);
  });

  it("reports an input that cannot be simulated instead of failing silently", () => {
    const { events, controller } = setup();
    const broken = input();

    controller.handle({
      type: "start",
      runId: 1,
      input: {
        ...broken,
        requestClasses: broken.requestClasses.map((requestClass) => ({
          ...requestClass,
          steps: requestClass.steps.map((step) => ({ ...step, nodeId: "ghost" as never })),
        })),
      },
    });

    expect(events.at(-1)).toMatchObject({ type: "error", failure: { kind: "validation" } });
  });

  it("gives the same steps for the same input, whatever the pace", () => {
    const run = (speed: number) => {
      const { events, clock, controller } = setup();
      controller.handle(start(1, { stepMs: 250, speed }));
      clock.runAll();
      return events.filter((event) => event.type === "frame");
    };

    expect(run(1)).toEqual(run(1000));
  });
});

class FakeWorker implements StreamWorkerLike {
  readonly sent: StreamRequest[] = [];
  terminated = false;
  private messageListeners: ((event: { data: StreamEvent }) => void)[] = [];
  private errorListeners: ((event: { message?: string }) => void)[] = [];

  postMessage(message: StreamRequest): void {
    this.sent.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  addEventListener(type: "message", listener: (event: { data: StreamEvent }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
  addEventListener(type: "message" | "error", listener: never): void {
    if (type === "message") {
      this.messageListeners.push(listener);
    } else {
      this.errorListeners.push(listener);
    }
  }
  reply(event: StreamEvent): void {
    this.messageListeners.forEach((listener) => {
      listener({ data: event });
    });
  }
  crash(message: string): void {
    this.errorListeners.forEach((listener) => {
      listener({ message });
    });
  }
}

describe("StreamingWorkerClient", () => {
  it("sends the requests with the id of the run, and passes the events of that run on", () => {
    const worker = new FakeWorker();
    const client = new StreamingWorkerClient(() => worker);
    const received: StreamEvent[] = [];

    const runId = client.start(input(), { speed: 2 }, (event) => received.push(event));
    client.pause();
    client.setSpeed(5);
    worker.reply({ type: "state", runId, state: "paused", speed: 2 });

    expect(worker.sent.map((message) => message.type)).toEqual(["start", "pause", "speed"]);
    expect(worker.sent[0]).toMatchObject({ type: "start", runId });
    expect(received).toHaveLength(1);
  });

  it("ignores what a run that was replaced still sends", () => {
    const worker = new FakeWorker();
    const client = new StreamingWorkerClient(() => worker);
    const received: StreamEvent[] = [];
    const first = client.start(input(), undefined, (event) => received.push(event));
    client.start(input(), undefined, (event) => received.push(event));

    worker.reply({ type: "state", runId: first, state: "running", speed: 1 });

    expect(received).toEqual([]);
  });

  it("reports a worker that crashes, and starts a new one for the next run", () => {
    const workers: FakeWorker[] = [];
    const client = new StreamingWorkerClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    });
    const received: StreamEvent[] = [];
    client.start(input(), undefined, (event) => received.push(event));

    workers[0]?.crash("boom");
    client.start(input(), undefined, () => undefined);

    expect(received[0]).toMatchObject({ type: "error", failure: { message: "boom" } });
    expect(workers).toHaveLength(2);
  });

  it("ends the worker when disposed", () => {
    const worker = new FakeWorker();
    const client = new StreamingWorkerClient(() => worker);
    client.start(input(), undefined, () => undefined);

    client.dispose();

    expect(worker.terminated).toBe(true);
  });
});
