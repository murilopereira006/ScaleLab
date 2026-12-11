import { ExecutionError } from "@scalelab/simulation-core";

/** What the queue orders. Entries that compare equal on time and priority keep arrival order. */
export interface QueueEntry<T> {
  readonly timeMs: number;
  /** Breaks ties between events at the same instant: lower runs first. */
  readonly priority: number;
  readonly payload: T;
}

/** What the queue keeps for an entry, and what it gives back: no copy is made on the way out. */
export interface HeapNode<T> extends QueueEntry<T> {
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
    this.pushAt(entry.timeMs, entry.priority, entry.payload);
  }

  /**
   * Adds an entry without making a description of it first (the node the queue keeps is the only
   * object made). Returns its insertion number, which no other entry has.
   */
  pushAt(timeMs: number, priority: number, payload: T): number {
    if (!Number.isFinite(timeMs) || !Number.isFinite(priority)) {
      throw new ExecutionError(
        "INVALID_EVENT_ORDER",
        `An event needs a finite time and priority (got ${String(timeMs)} and ${String(priority)}).`,
      );
    }
    const sequence = this.nextSequence;
    this.heap.push({ timeMs, priority, payload, sequence });
    this.nextSequence += 1;
    this.siftUp(this.heap.length - 1);
    return sequence;
  }

  /** The next entry without removing it. */
  peek(): HeapNode<T> | undefined {
    return this.heap[0];
  }

  /** Removes and returns the next entry. */
  pop(): HeapNode<T> | undefined {
    const first = this.heap[0];
    const last = this.heap.pop();
    if (first === undefined || last === undefined) {
      return undefined;
    }
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.siftDown(0);
    }
    return first;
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
