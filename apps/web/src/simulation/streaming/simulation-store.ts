import type { HybridFrame, SimulationMode } from "@scalelab/hybrid-engine";
import type {
  Intervention,
  RequestTrace,
  SimulationInput,
  SyntheticLogEntry,
} from "@scalelab/simulation-core";
import { create } from "zustand";
import type { AnalysisFailure } from "../analytical-worker-protocol";
import type {
  EngineDiagnostics,
  StreamEvent,
  StreamRequest,
  StreamSummary,
} from "./streaming-protocol";
import { createStreamingWorkerClient } from "./create-streaming-worker";
import type { StreamingWorkerClient } from "./streaming-worker-client";

/** Steps the store keeps for the charts. Older ones are dropped, and counted. */
export const MAX_KEPT_FRAMES = 600;

/** Sampled traces and log lines the store keeps. Older ones are dropped. */
export const MAX_KEPT_TRACES = 100;
export const MAX_KEPT_LOG_LINES = 300;

export type SimulationStatus = "idle" | "running" | "paused" | "done" | "cancelled" | "error";

/** An intervention the run accepted, and when it takes effect. */
export interface AcceptedIntervention {
  readonly id: string;
  readonly effectiveFromMs: number;
  /** What was asked, when this page sent it. */
  readonly intervention: Intervention | null;
}

/**
 * State of the simulation that is playing, kept apart from the editor's. It holds what the
 * interface draws: the last steps (aggregated), how far the run is, the modes of the nodes and
 * the totals at the end. It never holds an event or a request of the simulation.
 */
export interface SimulationState {
  readonly status: SimulationStatus;
  readonly runId: number | null;
  /** Virtual milliseconds per real millisecond. */
  readonly speed: number;
  readonly progress: {
    readonly timeMs: number;
    readonly stepIndex: number;
    readonly stepCount: number;
  } | null;
  /** The last steps of the run, oldest first, at most `MAX_KEPT_FRAMES`. */
  readonly frames: readonly HybridFrame[];
  /** Steps that were dropped from the front of `frames`. */
  readonly droppedFrames: number;
  /** The last sampled request traces, oldest first, at most `MAX_KEPT_TRACES`. */
  readonly traces: readonly RequestTrace[];
  /** The last lines of the synthetic log, oldest first, at most `MAX_KEPT_LOG_LINES`. */
  readonly logs: readonly SyntheticLogEntry[];
  /** What the engine has spent so far, for the diagnostics panel. */
  readonly diagnostics: EngineDiagnostics | null;
  readonly modes: Readonly<Record<string, SimulationMode>>;
  readonly downNodes: readonly string[];
  readonly interventions: readonly AcceptedIntervention[];
  /** What this page sent to the run, by id, to describe it once the run accepts it. */
  readonly sentInterventions: Readonly<Record<string, Intervention>>;
  readonly rejectedInterventions: readonly AnalysisFailure[];
  readonly summary: StreamSummary | null;
  readonly error: AnalysisFailure | null;

  readonly start: (
    input: SimulationInput,
    options?: Extract<StreamRequest, { type: "start" }>["options"],
  ) => void;
  readonly pause: () => void;
  readonly resume: () => void;
  readonly setSpeed: (factor: number) => void;
  readonly intervene: (intervention: Intervention) => void;
  readonly cancel: () => void;
  /** Applies what the worker sent. */
  readonly receive: (event: StreamEvent) => void;
  readonly reset: () => void;
}

const EMPTY = {
  status: "idle",
  runId: null,
  speed: 1,
  progress: null,
  frames: [],
  droppedFrames: 0,
  traces: [],
  logs: [],
  diagnostics: null,
  modes: {},
  downNodes: [],
  interventions: [],
  sentInterventions: {},
  rejectedInterventions: [],
  summary: null,
  error: null,
} as const;

/** The state after an event of the worker. Events of another run are not applied. */
export function applyStreamEvent(
  state: Pick<
    SimulationState,
    | "runId"
    | "frames"
    | "droppedFrames"
    | "traces"
    | "logs"
    | "diagnostics"
    | "interventions"
    | "sentInterventions"
    | "rejectedInterventions"
    | "status"
    | "speed"
    | "progress"
    | "modes"
    | "downNodes"
    | "summary"
    | "error"
  >,
  event: StreamEvent,
): Partial<SimulationState> {
  if (state.runId !== null && event.runId !== state.runId) {
    return {};
  }
  switch (event.type) {
    case "started":
      return {
        status: "running",
        progress: {
          timeMs: event.snapshot.timeMs,
          stepIndex: event.snapshot.stepIndex,
          stepCount: event.snapshot.stepCount,
        },
        modes: event.snapshot.modes,
        downNodes: event.snapshot.downNodes,
      };
    case "frame": {
      const kept = [...state.frames, event.frame];
      const overflow = Math.max(0, kept.length - MAX_KEPT_FRAMES);
      return {
        frames: overflow === 0 ? kept : kept.slice(overflow),
        droppedFrames: state.droppedFrames + overflow,
        progress: {
          timeMs: event.frame.endMs,
          stepIndex: event.frame.index + 1,
          stepCount: state.progress?.stepCount ?? event.frame.index + 1,
        },
      };
    }
    case "telemetry":
      return {
        traces: [...state.traces, ...event.traces].slice(-MAX_KEPT_TRACES),
        logs: [...state.logs, ...event.logs].slice(-MAX_KEPT_LOG_LINES),
      };
    case "diagnostics":
      return { diagnostics: event.diagnostics };
    case "state":
      return { status: event.state, speed: event.speed };
    case "intervened":
      return {
        interventions: [
          ...state.interventions,
          {
            id: event.interventionId,
            effectiveFromMs: event.effectiveFromMs,
            intervention: state.sentInterventions[event.interventionId] ?? null,
          },
        ],
      };
    case "intervention-rejected":
      return { rejectedInterventions: [...state.rejectedInterventions, event.failure] };
    case "done":
      return { status: "done", summary: event.summary };
    case "error":
      return { status: "error", error: event.failure };
  }
}

/** A simulation store that talks to this client. The application has one; tests make their own. */
export interface SimulationStoreOptions {
  /**
   * The events that arrive within this many milliseconds are applied together, as one update of
   * the store, so that a run that sends a step every few milliseconds does not make the page
   * draw at that rate. Zero applies each event as it arrives. Only the drawing is paced: every
   * step is kept and none is dropped.
   */
  readonly flushIntervalMs?: number;
}

/** The pace at which the application's store hands steps to the page. */
export const DEFAULT_FLUSH_INTERVAL_MS = 100;

/**
 * How long a run that was asked to stop has to say so. The worker stops between two steps; a step
 * that takes longer than this is cut short by ending the worker, so that Stop always works.
 */
export const CANCEL_GRACE_MS = 1500;

/** The statuses after which the run has nothing more to do, so its worker is not needed. */
const FINISHED: readonly SimulationStatus[] = ["done", "cancelled", "error"];

export function createSimulationStore(
  client: StreamingWorkerClient,
  { flushIntervalMs = 0 }: SimulationStoreOptions = {},
) {
  return create<SimulationState>()((set, get) => {
    let pending: StreamEvent[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelTimer: ReturnType<typeof setTimeout> | null = null;

    const clearCancelTimer = () => {
      if (cancelTimer !== null) {
        clearTimeout(cancelTimer);
        cancelTimer = null;
      }
    };

    const flush = () => {
      timer = null;
      const batch = pending;
      pending = [];
      if (batch.length === 0) {
        return;
      }
      let state = get();
      let changes: Partial<SimulationState> = {};
      for (const event of batch) {
        const next = applyStreamEvent(state, event);
        changes = { ...changes, ...next };
        state = { ...state, ...next };
      }
      set(changes);
    };
    const discardPending = () => {
      pending = [];
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    return {
      ...EMPTY,
      start: (input, options) => {
        clearCancelTimer();
        discardPending();
        // The interventions the run starts with (the ones saved in the project) are already part
        // of it: they show on the timeline from the start, at the time they were stamped with.
        const initial = options?.interventions ?? [];
        set({
          ...EMPTY,
          status: "running",
          speed: options?.speed ?? 1,
          interventions: initial.map((intervention) => ({
            id: intervention.id,
            effectiveFromMs: intervention.atVirtualTimeMs,
            intervention,
          })),
          sentInterventions: Object.fromEntries(initial.map((entry) => [entry.id, entry])),
        });
        const runId = client.start(input, options, (event) => {
          if (flushIntervalMs <= 0) {
            get().receive(event);
            return;
          }
          pending.push(event);
          timer ??= setTimeout(flush, flushIntervalMs);
        });
        set({ runId });
      },
      pause: () => {
        client.pause();
      },
      resume: () => {
        client.resume();
      },
      setSpeed: (factor) => {
        client.setSpeed(factor);
      },
      intervene: (intervention) => {
        set({ sentInterventions: { ...get().sentInterventions, [intervention.id]: intervention } });
        client.intervene(intervention);
      },
      cancel: () => {
        client.cancel();
        clearCancelTimer();
        // If the worker does not answer in time (a long step), it is ended and the run is over.
        cancelTimer = setTimeout(() => {
          cancelTimer = null;
          if (!FINISHED.includes(get().status)) {
            discardPending();
            client.dispose();
            set({ status: "cancelled" });
          }
        }, CANCEL_GRACE_MS);
      },
      receive: (event) => {
        set(applyStreamEvent(get(), event));
        // A run that is over leaves nothing running: its worker, and what it holds, are released.
        if (FINISHED.includes(get().status)) {
          clearCancelTimer();
          client.dispose();
        }
      },
      reset: () => {
        clearCancelTimer();
        discardPending();
        client.dispose();
        set({ ...EMPTY });
      },
    };
  });
}

export const useSimulationStore = createSimulationStore(createStreamingWorkerClient(), {
  flushIntervalMs: DEFAULT_FLUSH_INTERVAL_MS,
});
