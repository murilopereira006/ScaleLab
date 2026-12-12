import { ExecutionError } from "@scalelab/simulation-core";
import type { VirtualClock } from "../clock/virtual-clock";
import { TimeWeightedAverage } from "../resources/time-weighted-average";

interface QueueNode<T> {
  readonly key: number;
  readonly item: T;
  /** Virtual time after which nobody is waiting for the result any more. */
  readonly deadlineMs: number;
  previous: QueueNode<T> | null;
  next: QueueNode<T> | null;
}

export type OfferResult = "queued" | "rejected";

export interface TakeResult<T> {
  /** The first waiting item that has not expired, or undefined when there is none. */
  readonly next: T | undefined;
  /** Items that were dropped on the way because their deadline had passed. */
  readonly expired: readonly T[];
}

/**
 * A first-in, first-out waiting room with a limit. When it is full a new arrival is rejected
 * (the 503 of an overloaded server), and an item whose deadline passes while it waits is dropped
 * instead of being served too late to matter. Each item has a numeric key so that it can be
 * taken out of the middle in constant time, for example when its client times out.
 */
export class BoundedFifoQueue<T> {
  private head: QueueNode<T> | null = null;
  private tail: QueueNode<T> | null = null;
  private readonly nodesByKey = new Map<number, QueueNode<T>>();
  private readonly lengthOverTime: TimeWeightedAverage;
  private limit: number;
  private rejectedTotal = 0;
  private expiredTotal = 0;

  constructor(
    capacity: number,
    private readonly clock: VirtualClock,
  ) {
    if (!Number.isInteger(capacity) || capacity < 0) {
      throw new ExecutionError(
        "INVALID_QUEUE_CAPACITY",
        `A queue needs a whole, non-negative capacity (got ${String(capacity)}).`,
      );
    }
    this.limit = capacity;
    this.lengthOverTime = new TimeWeightedAverage(clock.now(), 0);
  }

  get capacity(): number {
    return this.limit;
  }

  /** Changes the limit. What already waits stays, even above a lowered limit: only new arrivals are refused. */
  setCapacity(capacity: number): void {
    if (!Number.isInteger(capacity) || capacity < 0) {
      throw new ExecutionError(
        "INVALID_QUEUE_CAPACITY",
        `A queue needs a whole, non-negative capacity (got ${String(capacity)}).`,
      );
    }
    this.limit = capacity;
  }

  get length(): number {
    return this.nodesByKey.size;
  }

  get peakLength(): number {
    return this.lengthOverTime.peak;
  }

  get rejectedCount(): number {
    return this.rejectedTotal;
  }

  get expiredCount(): number {
    return this.expiredTotal;
  }

  meanLength(): number {
    return this.lengthOverTime.mean(this.clock.now());
  }

  has(key: number): boolean {
    return this.nodesByKey.has(key);
  }

  /** Puts an item at the back, or rejects it when the queue is full. */
  offer(key: number, item: T, deadlineMs = Number.POSITIVE_INFINITY): OfferResult {
    if (this.nodesByKey.has(key)) {
      throw new ExecutionError("DUPLICATE_QUEUE_KEY", `Key ${String(key)} is already waiting.`);
    }
    if (this.nodesByKey.size >= this.limit) {
      this.rejectedTotal += 1;
      return "rejected";
    }
    const node: QueueNode<T> = { key, item, deadlineMs, previous: this.tail, next: null };
    if (this.tail === null) {
      this.head = node;
    } else {
      this.tail.next = node;
    }
    this.tail = node;
    this.nodesByKey.set(key, node);
    this.recordLength();
    return "queued";
  }

  /**
   * Takes the item that has waited longest and is still wanted. Items at the front whose
   * deadline is at or before the current time are dropped and returned as expired.
   */
  take(): TakeResult<T> {
    const nowMs = this.clock.now();
    const expired: T[] = [];
    while (this.head !== null) {
      const node = this.head;
      this.unlink(node);
      if (node.deadlineMs <= nowMs) {
        this.expiredTotal += 1;
        expired.push(node.item);
        continue;
      }
      this.recordLength();
      return { next: node.item, expired };
    }
    if (expired.length > 0) {
      this.recordLength();
    }
    return { next: undefined, expired };
  }

  /** Starts measuring length, rejections and expirations again from now. */
  resetStats(): void {
    this.lengthOverTime.reset(this.clock.now());
    this.rejectedTotal = 0;
    this.expiredTotal = 0;
  }

  /** The item at the front, or undefined when the queue is empty. */
  peekItem(): T | undefined {
    return this.head?.item;
  }

  /** The deadline of the item at the front, or undefined when the queue is empty. */
  peekDeadline(): number | undefined {
    return this.head?.deadlineMs;
  }

  /**
   * Drops the items at the front whose deadline has passed and returns them. When every item
   * has the same time to live, the expired ones are exactly the oldest, so this finds them all.
   */
  purgeExpired(): T[] {
    const nowMs = this.clock.now();
    const expired: T[] = [];
    while (this.head !== null && this.head.deadlineMs <= nowMs) {
      const node = this.head;
      this.unlink(node);
      this.expiredTotal += 1;
      expired.push(node.item);
    }
    if (expired.length > 0) {
      this.recordLength();
    }
    return expired;
  }

  /** Takes an item out of the queue wherever it is, as when its client gives up. */
  remove(key: number): T | undefined {
    const node = this.nodesByKey.get(key);
    if (node === undefined) {
      return undefined;
    }
    this.unlink(node);
    this.expiredTotal += 1;
    this.recordLength();
    return node.item;
  }

  private unlink(node: QueueNode<T>): void {
    if (node.previous === null) {
      this.head = node.next;
    } else {
      node.previous.next = node.next;
    }
    if (node.next === null) {
      this.tail = node.previous;
    } else {
      node.next.previous = node.previous;
    }
    this.nodesByKey.delete(node.key);
  }

  private recordLength(): void {
    this.lengthOverTime.update(this.clock.now(), this.nodesByKey.size);
  }
}
