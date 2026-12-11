import type { HybridFrame, HybridSnapshot } from "@scalelab/hybrid-engine";
import type { Intervention, SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import type { StreamEvent, StreamRequest } from "./streaming-protocol";
import { MAX_KEPT_FRAMES, applyStreamEvent, createSimulationStore } from "./simulation-store";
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
  droppedFrames: 0,
  interventions: [],
  rejectedInterventions: [],
  status: "idle",
  speed: 1,
  progress: null,
  modes: {},
  downNodes: [],
  summary: null,
  error: null,
} as const;
