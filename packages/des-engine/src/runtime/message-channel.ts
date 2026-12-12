import type { VirtualClock } from "../clock/virtual-clock";
import { LatencyHistogram } from "../metrics/latency-histogram";
import { BoundedFifoQueue } from "../queues/bounded-fifo-queue";

/** A message waiting to become a job. */
export interface MessageRecord {
  readonly key: number;
  readonly classIndex: number;
  /** The version of the paths the message was published in. */
  readonly generation: number;
  /** The step the job starts at, which runs on the worker. */
  readonly stepIndex: number;
  readonly publishedAtMs: number;
}

/**
 * The messages that go from one message queue to one worker. A message is published by a step
 * and later becomes a job, which has its own lifecycle and its own metrics: the publisher does
 * not wait for it.
 */
/** A publisher waiting for room in a full queue. */
export interface BlockedPublish {
  readonly callId: number;
  readonly stepIndex: number;
  readonly since: number;
}

export class MessageChannel {
  readonly queue: BoundedFifoQueue<MessageRecord>;
  /** Jobs the worker is running: it takes a new one only while this is below its slots. */
  activeJobs = 0;
  /** Jobs each replica of the worker is running, when the replicas consume on their own. */
  readonly activeByReplica: number[] = [];
  /** Where the search for a replica with room starts, so that equals take turns. */
  nextReplica = 0;
  published = 0;
  started = 0;
  completed = 0;
  failed = 0;
  /** Messages dropped because they stayed past the retention time. */
  expired = 0;
  /** Messages the queue refused because it was full. */
  rejected = 0;
  /** Publishers waiting for room, in the order they arrived (the `block` policy). */
  readonly blocked = new Map<number, BlockedPublish>();
  /** Publishes that had to wait for room, and how long each waited, in milliseconds. */
  blockedPublishes = 0;
  readonly blockedMs = new LatencyHistogram();
  peakBlocked = 0;
  /** The event that drops the oldest message when its retention ends, while pending. */
  expiryHandle: number | null = null;
  /** Time from publication to the start of the job, in milliseconds. */
  readonly waitMs = new LatencyHistogram();
  /** Time from publication to the end of the job, in milliseconds. */
  readonly sojournMs = new LatencyHistogram();

  constructor(
    readonly queueNodeId: string,
    readonly workerNodeId: string,
    readonly retentionMs: number,
    maxMessages: number,
    clock: VirtualClock,
  ) {
    this.queue = new BoundedFifoQueue<MessageRecord>(maxMessages, clock);
  }

  get key(): string {
    return `${this.queueNodeId}->${this.workerNodeId}`;
  }
}
