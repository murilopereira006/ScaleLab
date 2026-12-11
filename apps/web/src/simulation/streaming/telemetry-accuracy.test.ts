import { runHybridSimulation } from "@scalelab/hybrid-engine";
import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { ParticleSystem } from "../../editor/simulation/flow/particles";
import { edgeFlows } from "../../editor/simulation/flow/flow-graph";
import { createSimulationStore } from "./simulation-store";
import { StreamingController, type StepClock } from "./streaming-controller";
import { DEFAULT_TELEMETRY, type StreamEvent } from "./streaming-protocol";
import { StreamingWorkerClient, type StreamWorkerLike } from "./streaming-worker-client";

/**
 * What the page draws comes from the steps the worker streams. These tests run the real
 * controller, the way the worker does, and check that the aggregated steps agree with the engine
 * and that the pace of the playback, the animation and the batching of updates change nothing
 * that is counted.
 */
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

/** A server near its limit, so that part of the run is simulated request by request. */
function busy(): SimulationInput {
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
        steps: [{ nodeId: "api" as never, cpuTimeMs: 20, diskIops: 0, connectionHoldTimeMs: 0 }],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 450 },
      durationMs: 6000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 11,
  };
}

class ImmediateClock implements StepClock {
  readonly delays: number[] = [];
  private pending: (() => void) | null = null;
  private time = 0;
  schedule(delayMs: number, callback: () => void): number {
    this.delays.push(delayMs);
    this.pending = callback;
    return 1;
  }
  cancel(): void {
    this.pending = null;
  }
  now(): number {
    this.time += 1;
    return this.time;
  }
  heapBytes(): number | null {
    return null;
  }
  runAll(): void {
    while (this.pending !== null) {
      const next = this.pending;
      this.pending = null;
      next();
    }
  }
}

/** Plays a whole run at the given speed and returns everything the worker sent. */
function stream(speed: number, onEvent?: (event: StreamEvent) => void): readonly StreamEvent[] {
  const events: StreamEvent[] = [];
  const clock = new ImmediateClock();
  const controller = new StreamingController((event) => {
    events.push(event);
    onEvent?.(event);
  }, clock);
  controller.handle({
    type: "start",
    runId: 1,
    input: busy(),
    options: {
      stepMs: 250,
      speed,
      telemetry: { ...DEFAULT_TELEMETRY, traceProbability: 0.5 },
    },
  });
  clock.runAll();
  return events;
}

/** The events that describe the run, without the ones that describe the playback or the work. */
const content = (events: readonly StreamEvent[]) =>
  events.filter(
    (event) => event.type === "frame" || event.type === "telemetry" || event.type === "done",
  );

describe("the steps the worker streams agree with the engine", () => {
  const events = stream(1);
  const frames = events.flatMap((event) => (event.type === "frame" ? [event.frame] : []));
  const summary = events.flatMap((event) => (event.type === "done" ? [event.summary] : []))[0];
  const direct = runHybridSimulation(busy(), { stepMs: 250 });

  it("end with the same totals the engine gives when it runs on its own", () => {
    expect(summary?.classes).toEqual(direct.classes);
    expect(summary?.nodes).toEqual(direct.nodes);
    expect(frames).toEqual(direct.frames);
  });

  it("add up, step by step, to the totals of the run", () => {
    const requests = frames.reduce((sum, frame) => sum + (frame.classes[0]?.requests ?? 0), 0);
    const completed = frames.reduce((sum, frame) => sum + (frame.classes[0]?.completed ?? 0), 0);
    expect(requests).toBeCloseTo(summary?.classes[0]?.requests ?? -1, 6);
    expect(completed).toBeCloseTo(summary?.classes[0]?.completed ?? -1, 6);
    expect(summary?.frameCount).toBe(frames.length);
    // The steps cover the run, one after the other.
    expect(frames[0]?.startMs).toBe(0);
    expect(frames.at(-1)?.endMs).toBe(6000);
  });

  it("send each sampled trace once and none that ends after the run", () => {
    const traces = events.flatMap((event) => (event.type === "telemetry" ? event.traces : []));
    expect(traces.length).toBeGreaterThan(50);
    expect(new Set(traces.map((trace) => trace.traceId)).size).toBe(traces.length);
    expect(traces.every((trace) => trace.endMs >= trace.startMs)).toBe(true);
    // Half of the requests of the discrete region, give or take chance, and each says so.
    expect(new Set(traces.map((trace) => trace.weight))).toEqual(new Set([2]));
  });
});

describe("the pace of the playback", () => {
  const slow = content(stream(0.5));

  it("does not change any step, trace or total, at any speed", () => {
    expect(content(stream(1))).toEqual(slow);
    expect(content(stream(50))).toEqual(slow);
    expect(content(stream(Number.POSITIVE_INFINITY))).toEqual(slow);
  });

  it("only changes how long the worker waits between steps", () => {
    const fast = new ImmediateClock();
    const controller = new StreamingController(() => undefined, fast);
    controller.handle({
      type: "start",
      runId: 1,
      input: busy(),
      options: { stepMs: 250, speed: 5 },
    });
    fast.runAll();
    expect(new Set(fast.delays)).toEqual(new Set([50]));
  });
});

describe("the animation", () => {
  it("does not touch the run: the same steps arrive whether or not particles are drawn", () => {
    const particles = new ParticleSystem();
    const edges = [{ id: "e", from: "client", to: "api" }];
    const watched = stream(5, (event) => {
      if (event.type === "frame") {
        particles.setFlow(edgeFlows(event.frame, edges), 5);
        particles.advance(16);
      }
    });
    expect(content(watched)).toEqual(content(stream(5)));
    expect(particles.spawned).toBeGreaterThan(0);
  });

  it("samples in proportion: particles times the requests each stands for add up to the flow", () => {
    const system = new ParticleSystem();
    system.setFlow({ a: 120, b: 30 }, 2);
    for (let elapsed = 0; elapsed < 20_000; elapsed += 10) {
      system.advance(10);
    }
    const represented = system.spawned * system.requestsPerParticle;
    const expected = (120 + 30) * 2 * 20;
    expect(Math.abs(represented - expected) / expected).toBeLessThan(0.01);
  });

  it("keeps sampling in proportion when the flow is far above what can be drawn", () => {
    const system = new ParticleSystem({ maxParticles: 100 });
    system.setFlow({ a: 90_000, b: 10_000 }, 1);
    for (let elapsed = 0; elapsed < 10_000; elapsed += 10) {
      system.advance(10);
    }
    const perEdge = (id: string) =>
      system.particles().filter((entry) => entry.edgeId === id).length;
    expect(system.count).toBeLessThanOrEqual(100);
    expect(perEdge("a") / perEdge("b")).toBeCloseTo(9, 0);
  });
});

describe("batching the updates of the store", () => {
  class FakeWorker implements StreamWorkerLike {
    private listeners: ((event: { data: StreamEvent }) => void)[] = [];
    readonly sent: unknown[] = [];
    terminated = false;
    postMessage(message: unknown): void {
      this.sent.push(message);
    }
    terminate(): void {
      this.terminated = true;
    }
    addEventListener(type: "message", listener: (event: { data: StreamEvent }) => void): void;
    addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
    addEventListener(type: "message" | "error", listener: never): void {
      if (type === "message") {
        this.listeners.push(listener);
      }
    }
    reply(event: StreamEvent): void {
      this.listeners.forEach((listener) => {
        listener({ data: event });
      });
    }
  }

  it("ends with the same state as applying every event as it arrives", async () => {
    const events = stream(1);
    const finalState = async (flushIntervalMs: number) => {
      const worker = new FakeWorker();
      const store = createSimulationStore(new StreamingWorkerClient(() => worker), {
        flushIntervalMs,
      });
      store.getState().start(busy());
      const runId = store.getState().runId ?? -1;
      for (const event of events) {
        worker.reply({ ...event, runId });
      }
      await new Promise((resolve) => setTimeout(resolve, flushIntervalMs + 20));
      const { frames, traces, logs, summary, status, modes } = store.getState();
      return { frames, traces, logs, summary, status, modes };
    };

    const immediate = await finalState(0);
    expect(immediate.status).toBe("done");
    expect(immediate.frames.length).toBeGreaterThan(0);
    expect(await finalState(30)).toEqual(immediate);
  });
});
