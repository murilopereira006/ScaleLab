import { ExecutionError } from "@scalelab/simulation-core";

/** What the queue orders. Entries that compare equal on time and priority keep arrival order. */
export interface QueueEntry<T> {
  readonly timeMs: number;
  /** Breaks ties between events at the same instant: lower runs first. */
  readonly priority: number;
  readonly payload: T;
}

interface HeapNode<T> extends QueueEntry<T> {
  /** Insertion number: the final tie-break, which makes the order total and reproducible. */
  readonly sequence: number;
}

/**
 * A binary min-heap of events ordered by time, then priority, then insertion order. Because the
 * order is total, two runs that schedule the same events pop them in the same order, which is
 * what makes a seeded simulation reproducible.
 */
export class EventQueue<T> {
  private readonly heap: HeapNode<T>[] = [];
  private nextSequence = 0;

  get size(): number {
    return this.heap.length;
  }

  isEmpty(): boolean {
    return this.heap.length === 0;
  }

  push(entry: QueueEntry<T>): void {
    if (!Number.isFinite(entry.timeMs) || !Number.isFinite(entry.priority)) {
      throw new ExecutionError(
        "INVALID_EVENT_ORDER",
        `An event needs a finite time and priority (got ${String(entry.timeMs)} and ${String(entry.priority)}).`,
      );
    }
    this.heap.push({ ...entry, sequence: this.nextSequence });
    this.nextSequence += 1;
    this.siftUp(this.heap.length - 1);
  }

  /** The next entry without removing it. */
  peek(): QueueEntry<T> | undefined {
    return this.heap[0];
  }

  /** Removes and returns the next entry. */
  pop(): QueueEntry<T> | undefined {
    const first = this.heap[0];
    const last = this.heap.pop();
    if (first === undefined || last === undefined) {
      return undefined;
    }
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.siftDown(0);
    }
    return { timeMs: first.timeMs, priority: first.priority, payload: first.payload };
  }

  private siftUp(start: number): void {
    let index = start;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (!this.precedes(index, parent)) {
        return;
      }
      this.swap(index, parent);
      index = parent;
    }
  }

  private siftDown(start: number): void {
    let index = start;
    for (;;) {
      const left = 2 * index + 1;
      const right = left + 1;
      let smallest = index;
      if (left < this.heap.length && this.precedes(left, smallest)) {
        smallest = left;
      }
      if (right < this.heap.length && this.precedes(right, smallest)) {
        smallest = right;
      }
      if (smallest === index) {
        return;
      }
      this.swap(index, smallest);
      index = smallest;
    }
  }

  private precedes(a: number, b: number): boolean {
    const first = this.heap[a];
    const second = this.heap[b];
    if (first === undefined || second === undefined) {
      return false;
    }
    if (first.timeMs !== second.timeMs) {
      return first.timeMs < second.timeMs;
    }
    if (first.priority !== second.priority) {
      return first.priority < second.priority;
    }
    return first.sequence < second.sequence;
  }

  private swap(a: number, b: number): void {
    const first = this.heap[a];
    const second = this.heap[b];
    if (first !== undefined && second !== undefined) {
      this.heap[a] = second;
      this.heap[b] = first;
    }
  }
}
