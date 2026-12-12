import type {
  ClassMetrics,
  EngineResult,
  LatencyHistogramData,
  NodeMetrics,
  RequestTrace,
  SyntheticLogEntry,
} from "@scalelab/simulation-core";

/** What happened to the requests of one class during the run. */
export interface DiscreteEventClassMetrics extends ClassMetrics {
  /** Requests that entered the system. */
  readonly arrived: number;
  /** Requests that got an answer. */
  readonly completed: number;
  /** Requests turned away because a queue was full. */
  readonly rejected: number;
  /** Requests that failed because a call ran out of retries after timing out or finding its node down. */
  readonly failed: number;
  /** Attempts made again after a call was rejected or timed out. */
  readonly retries: number;
  /** Requests whose client gave up before the answer, whatever happened to them afterwards. */
  readonly timedOut: number;
  /** Latency of the completed requests, in milliseconds. */
  readonly meanLatencyMs: number;
  readonly p50LatencyMs: number;
  readonly p95LatencyMs: number;
  readonly p99LatencyMs: number;
  readonly maxLatencyMs: number;
  /** The same latencies counted in fixed buckets, which can be compared and added across runs. */
  readonly latencyBuckets: LatencyHistogramData;
}

/** What happened at one node during the run. */
export interface DiscreteEventNodeMetrics extends NodeMetrics {
  /** Calls that reached the node. */
  readonly arrivals: number;
  /** Calls the node turned away because its queue was full. */
  readonly rejections: number;
  /** Mean time a query waited for a free connection, in milliseconds (databases). */
  readonly meanConnectionWaitMs: number;
  /** What each type of query cost the database: how many, and how long each stayed. */
  readonly queries: readonly {
    readonly queryType: string;
    readonly count: number;
    readonly meanTimeMs: number;
  }[];
  /** Lookups a cache received, and the ones it answered itself. Zero for other nodes. */
  readonly cacheLookups: number;
  readonly cacheHits: number;
  /** Misses of items that had expired, and insertions that pushed an item out of a full cache. */
  readonly cacheExpirations: number;
  readonly cacheEvictions: number;
  /** Items the cache is expected to hold at the end, and the most it can hold. */
  readonly cacheOccupancyItems: number;
  readonly cacheCapacityItems: number;
  /** For a node balanced replica by replica, what each replica received. Empty otherwise. */
  readonly replicas: readonly {
    readonly index: number;
    readonly arrivals: number;
    readonly rejections: number;
    readonly refusals: number;
  }[];
  /** Time the node was down, in milliseconds, because it or its server failed. */
  readonly downtimeMs: number;
  /** Calls refused or lost because the node was down. */
  readonly refusals: number;
  /** Calls dropped from the queue because their client had given up. */
  readonly expired: number;
  /** CPU work spent on requests whose client had given up, in core-milliseconds. */
  readonly wastedCpuMs: number;
  /** Average number of calls waiting for a slot. */
  readonly meanQueueLength: number;
  readonly peakQueueLength: number;
}

/** What happened to the messages that went from a message queue to a worker, and their jobs. */
export interface DiscreteEventAsyncMetrics {
  readonly queueNodeId: string;
  readonly workerNodeId: string;
  /** Messages the queue accepted. */
  readonly published: number;
  /** Jobs the worker started. */
  readonly started: number;
  readonly completed: number;
  /** Jobs that ended in error (a call ran out of retries, or was turned away). */
  readonly failed: number;
  /** Messages dropped after staying in the queue past its retention time. */
  readonly expired: number;
  /** Messages the queue turned away because it was full. */
  readonly rejected: number;
  /** Messages still waiting when the run ended. */
  readonly backlogAtEnd: number;
  readonly meanBacklog: number;
  readonly peakBacklog: number;
  /** Time from publication to the start of the job. */
  readonly meanWaitMs: number;
  readonly p95WaitMs: number;
  /** With the `block` policy: publishes that had to wait for room, and for how long. */
  readonly blockedPublishes: number;
  readonly peakBlocked: number;
  readonly meanBlockedMs: number;
  /** Time from publication to the end of the job. */
  readonly meanSojournMs: number;
  readonly p95SojournMs: number;
}

/** Counters of a run in progress, all cumulative since the start. */
export interface DiscreteEventSnapshot {
  readonly timeMs: number;
  readonly eventsProcessed: number;
  readonly classes: readonly {
    readonly requestClassId: string;
    readonly arrived: number;
    readonly completed: number;
    readonly rejected: number;
    readonly timedOut: number;
    readonly failed: number;
    readonly latencySumMs: number;
    /** Latencies of the completed requests, counted in the fixed buckets of the telemetry. */
    readonly latencyBuckets: LatencyHistogramData;
  }[];
  /** The last lines of the synthetic log, oldest first (made up by the simulator). */
  readonly logs: readonly SyntheticLogEntry[];
  /** How many lines were written since the start, kept or not. */
  readonly logsWritten: number;
  /** How many were left out by the limit per kind and second of the log options. */
  readonly logsSuppressed: number;
  /** The traces of the last requests that were sampled, oldest first. */
  readonly traces: readonly RequestTrace[];
  /** The messages and jobs behind each queue, counted since the start. */
  readonly asyncPaths: readonly {
    readonly queueNodeId: string;
    readonly workerNodeId: string;
    readonly published: number;
    readonly started: number;
    readonly completed: number;
    readonly failed: number;
    readonly expired: number;
    readonly rejected: number;
    /** Messages waiting in the queue now, and how long the oldest has waited, in milliseconds. */
    readonly backlog: number;
    readonly oldestMessageAgeMs: number;
    /** Time from publication to the end of the job, summed over the completed jobs, in milliseconds. */
    readonly sojournTotalMs: number;
  }[];
  /** Calls on each connection (from the node that called, or `client`, to the node that ran them). */
  readonly edges: readonly {
    readonly from: string;
    readonly to: string;
    readonly calls: number;
    readonly errors: number;
    /** Time the calls took, in total, in milliseconds: from the call to its answer. */
    readonly latencySumMs: number;
  }[];
  readonly nodes: readonly {
    readonly nodeId: string;
    readonly arrivals: number;
    readonly rejections: number;
    readonly completedCalls: number;
    readonly sojournTotalMs: number;
    /** Calls waiting for a slot or a connection, and slots in use, right now. */
    readonly queued: number;
    readonly slotsInUse: number;
    /** Core-milliseconds and slot-milliseconds in use so far, and the capacity of each. */
    readonly cpuBusyMs: number;
    readonly cpuCores: number;
    readonly slotBusyMs: number;
    readonly slots: number;
    /** For a cache: lookups, hits and items held right now. Zero for the other nodes. */
    readonly cacheLookups: number;
    readonly cacheHits: number;
    readonly cacheOccupancyItems: number;
  }[];
}

export interface DiscreteEventResult extends EngineResult {
  readonly kind: "discrete-event";
  readonly seed: number;
  /** Virtual time at which the last event happened, in milliseconds. */
  readonly simulatedDurationMs: number;
  readonly eventsProcessed: number;
  /** True when the run stopped at its time limit with work still to do. */
  readonly truncated: boolean;
  /** True when the run was cancelled before it finished: the figures are those of the moment. */
  readonly cancelled: boolean;
  readonly classes: readonly DiscreteEventClassMetrics[];
  readonly nodes: readonly DiscreteEventNodeMetrics[];
  /** One entry for each queue and worker pair that exchanged messages. */
  readonly asyncPaths: readonly DiscreteEventAsyncMetrics[];
}
