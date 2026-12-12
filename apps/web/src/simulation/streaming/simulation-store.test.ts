import type { HybridFrame, HybridSnapshot } from "@scalelab/hybrid-engine";
import type { Intervention, SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it, vi } from "vitest";
import type { StreamEvent, StreamRequest } from "./streaming-protocol";
import {
  CANCEL_GRACE_MS,
  MAX_KEPT_FRAMES,
  MAX_KEPT_LOG_LINES,
  MAX_KEPT_TRACES,
  applyStreamEvent,
  createSimulationStore,
} from "./simulation-store";
import { StreamingWorkerClient, type StreamWorkerLike } from "./streaming-worker-client";

class FakeWorker implements StreamWorkerLike {
  readonly sent: StreamRequest[] = [];
  private listeners: ((event: { data: StreamEvent }) => void)[] = [];
  terminated = false;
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
      this.listeners.push(listener);
    }
  }
  reply(event: StreamEvent): void {
    this.listeners.forEach((listener) => {
      listener({ data: event });
    });
  }
}

const input = { seed: 1 } as unknown as SimulationInput;
const frame = (index: number): HybridFrame => ({
  index,
  startMs: index * 100,
  endMs: (index + 1) * 100,
  ratePerSecond: 10,
  nodes: [],
  classes: [],
});
const snapshot = {
  timeMs: 0,
  stepIndex: 0,
  stepCount: 5,
  isDone: false,
  modes: { api: "discrete" },
  classes: [],
  region: null,
  lastFrame: null,
  replans: [],
  downNodes: [],
} as HybridSnapshot;

function setup() {
  const worker = new FakeWorker();
  const store = createSimulationStore(new StreamingWorkerClient(() => worker));
  return { worker, store };
}

describe("simulation store", () => {
  it("starts empty and idle", () => {
    const { store } = setup();

    expect(store.getState()).toMatchObject({
      status: "idle",
      frames: [],
      summary: null,
      error: null,
    });
  });

  it("starts a run through the worker and follows what it sends", () => {
    const { worker, store } = setup();
    store.getState().start(input, { stepMs: 100, speed: 4 });
    const runId = store.getState().runId ?? -1;

    worker.reply({ type: "started", runId, snapshot });
    worker.reply({ type: "frame", runId, frame: frame(0) });
    worker.reply({ type: "frame", runId, frame: frame(1) });

    expect(worker.sent[0]).toMatchObject({ type: "start", options: { stepMs: 100, speed: 4 } });
    expect(store.getState()).toMatchObject({
      status: "running",
      modes: { api: "discrete" },
      progress: { timeMs: 200, stepIndex: 2, stepCount: 5 },
    });
    expect(store.getState().frames).toHaveLength(2);
  });

  it("keeps only the last steps and counts the ones it dropped", () => {
    const { worker, store } = setup();
    store.getState().start(input);
    const runId = store.getState().runId ?? -1;

    for (let index = 0; index < MAX_KEPT_FRAMES + 25; index += 1) {
      worker.reply({ type: "frame", runId, frame: frame(index) });
    }

    expect(store.getState().frames).toHaveLength(MAX_KEPT_FRAMES);
    expect(store.getState().droppedFrames).toBe(25);
    expect(store.getState().frames[0]?.index).toBe(25);
  });

  it("passes the controls to the worker", () => {
    const { worker, store } = setup();
    store.getState().start(input);
    const intervention = {
      id: "i",
      atVirtualTimeMs: 0,
      action: { kind: "fail-node", nodeId: "api" },
    } as unknown as Intervention;

    store.getState().pause();
    store.getState().resume();
    store.getState().setSpeed(8);
    store.getState().intervene(intervention);
    store.getState().cancel();

    expect(worker.sent.map((message) => message.type)).toEqual([
      "start",
      "pause",
      "resume",
      "speed",
      "intervene",
      "cancel",
    ]);
  });

  it("records accepted and rejected interventions, the end of the run and failures", () => {
    const { worker, store } = setup();
    store.getState().start(input);
    const runId = store.getState().runId ?? -1;
    const failure = { kind: "validation", message: "no", issues: [] } as const;

    worker.reply({ type: "intervened", runId, interventionId: "i", effectiveFromMs: 300 });
    worker.reply({ type: "intervention-rejected", runId, failure });
    worker.reply({ type: "state", runId, state: "paused", speed: 2 });
    worker.reply({ type: "error", runId, failure });

    expect(store.getState()).toMatchObject({
      status: "error",
      speed: 2,
      interventions: [{ id: "i", effectiveFromMs: 300 }],
      rejectedInterventions: [failure],
      error: failure,
    });
  });

  it("ignores events of another run", () => {
    expect(
      applyStreamEvent({ ...EMPTY_STATE, runId: 2 }, { type: "frame", runId: 1, frame: frame(0) }),
    ).toEqual({});
  });

  it("keeps the last traces and log lines, a bounded number of them", () => {
    const trace = (traceId: number) => ({
      traceId,
      requestClassId: "web",
      startMs: 0,
      endMs: 5,
      outcome: "ok" as const,
      spans: [],
      sampled: true as const,
      weight: 10,
    });
    const line = (id: number) => ({
      id,
      atMs: id,
      level: "info" as const,
      nodeId: null,
      code: "x",
      message: "m",
      synthetic: true as const,
    });
    const first = applyStreamEvent(
      { ...EMPTY_STATE, runId: 1 },
      { type: "telemetry", runId: 1, traces: [trace(1)], logs: [line(1)] },
    );
    expect(first).toMatchObject({ traces: [{ traceId: 1 }], logs: [{ id: 1 }] });

    const many = applyStreamEvent(
      { ...EMPTY_STATE, runId: 1 },
      {
        type: "telemetry",
        runId: 1,
        traces: Array.from({ length: MAX_KEPT_TRACES + 5 }, (_, index) => trace(index)),
        logs: Array.from({ length: MAX_KEPT_LOG_LINES + 5 }, (_, index) => line(index)),
      },
    );
    expect(many.traces).toHaveLength(MAX_KEPT_TRACES);
    expect(many.traces?.[0]?.traceId).toBe(5);
    expect(many.logs).toHaveLength(MAX_KEPT_LOG_LINES);
  });

  it("starts a run with the interventions of the project, already on its timeline", () => {
    const { worker, store } = setup();
    const saved = {
      id: "saved-1",
      atVirtualTimeMs: 4000,
      action: { kind: "fail-node", nodeId: "api" },
    } as unknown as Intervention;

    store.getState().start(input, { interventions: [saved] });

    expect(worker.sent[0]).toMatchObject({ type: "start", options: { interventions: [saved] } });
    expect(store.getState().interventions).toEqual([
      { id: "saved-1", effectiveFromMs: 4000, intervention: saved },
    ]);
    expect(store.getState().sentInterventions["saved-1"]).toBe(saved);
  });

  it("goes back to nothing, and ends the worker, when reset", () => {
    const { worker, store } = setup();
    store.getState().start(input);
    const runId = store.getState().runId ?? -1;
    worker.reply({ type: "frame", runId, frame: frame(0) });

    store.getState().reset();

    expect(store.getState()).toMatchObject({ status: "idle", frames: [], runId: null });
    expect(worker.terminated).toBe(true);
  });

  it("never holds an event or a request of the simulation", () => {
    const { worker, store } = setup();
    store.getState().start(input);
    const runId = store.getState().runId ?? -1;
    worker.reply({ type: "frame", runId, frame: frame(0) });

    expect(JSON.stringify(store.getState().frames)).not.toMatch(/callId|requestId|eventsProcessed/);
  });
});

const EMPTY_STATE = {
  runId: null,
  frames: [],
  traces: [],
  logs: [],
  diagnostics: null,
  droppedFrames: 0,
  interventions: [],
  sentInterventions: {},
  rejectedInterventions: [],
  status: "idle",
  speed: 1,
  progress: null,
  modes: {},
  downNodes: [],
  summary: null,
  error: null,
} as const;

describe("a store that paces what it hands to the page", () => {
  const input = {} as SimulationInput;

  it("applies the events that come close together as one update, none lost", () => {
    vi.useFakeTimers();
    try {
      const worker = new FakeWorker();
      const store = createSimulationStore(new StreamingWorkerClient(() => worker), {
        flushIntervalMs: 100,
      });
      let updates = 0;
      store.subscribe(() => {
        updates += 1;
      });
      store.getState().start(input);
      const runId = store.getState().runId ?? -1;
      const before = updates;

      for (let index = 0; index < 5; index += 1) {
        worker.reply({ type: "frame", runId, frame: frame(index) });
      }
      expect(store.getState().frames).toHaveLength(0);

      vi.advanceTimersByTime(100);

      expect(store.getState().frames.map((entry) => entry.index)).toEqual([0, 1, 2, 3, 4]);
      expect(updates - before).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the order of the events and forgets what a restarted run had waiting", () => {
    vi.useFakeTimers();
    try {
      const worker = new FakeWorker();
      const store = createSimulationStore(new StreamingWorkerClient(() => worker), {
        flushIntervalMs: 50,
      });
      store.getState().start(input);
      const firstRun = store.getState().runId ?? -1;
      worker.reply({ type: "frame", runId: firstRun, frame: frame(0) });
      worker.reply({ type: "state", runId: firstRun, state: "paused", speed: 2 });

      store.getState().start(input);
      vi.advanceTimersByTime(50);
      expect(store.getState().frames).toHaveLength(0);

      const secondRun = store.getState().runId ?? -1;
      worker.reply({ type: "frame", runId: secondRun, frame: frame(0) });
      worker.reply({ type: "state", runId: secondRun, state: "paused", speed: 2 });
      vi.advanceTimersByTime(50);
      expect(store.getState()).toMatchObject({ status: "paused", speed: 2 });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ending a run", () => {
  it("releases the worker when the run says it is over", () => {
    const { worker, store } = setup();
    store.getState().start(input);
    const runId = store.getState().runId ?? 0;

    worker.reply({ type: "state", runId, state: "cancelled", speed: 1 });

    expect(store.getState().status).toBe("cancelled");
    expect(worker.terminated).toBe(true);
  });

  it("ends the worker itself when a stopped run does not answer, so that Stop always works", () => {
    vi.useFakeTimers();
    const { worker, store } = setup();
    store.getState().start(input);

    store.getState().cancel();
    expect(worker.sent.at(-1)).toEqual({ type: "cancel" });
    expect(store.getState().status).toBe("running");
    expect(worker.terminated).toBe(false);

    vi.advanceTimersByTime(CANCEL_GRACE_MS + 1);

    expect(store.getState().status).toBe("cancelled");
    expect(worker.terminated).toBe(true);
    vi.useRealTimers();
  });

  it("does not end a run that has answered in time", () => {
    vi.useFakeTimers();
    const { worker, store } = setup();
    store.getState().start(input);
    const runId = store.getState().runId ?? 0;
    store.getState().cancel();

    worker.reply({ type: "state", runId, state: "cancelled", speed: 1 });
    vi.advanceTimersByTime(CANCEL_GRACE_MS * 2);

    expect(store.getState().status).toBe("cancelled");
    vi.useRealTimers();
  });

  it("starts a new run after one was ended, with a worker of its own", () => {
    const { store } = setup();
    store.getState().start(input);
    const first = store.getState().runId;
    store.getState().cancel();
    store.getState().start(input);
    expect(store.getState().runId).not.toBe(first);
    expect(store.getState().status).toBe("running");
  });
});
