import type { RandomStream } from "../random";

/** An item kept by the sampler, with the weight it was offered with. */
export interface WeightedSample<T> {
  readonly item: T;
  readonly weight: number;
}

interface Entry<T> extends WeightedSample<T> {
  /** `u^(1/weight)` for a uniform `u`: the larger, the likelier the item is to stay. */
  readonly key: number;
}

/**
 * Keeps `capacity` representative items out of a stream of any length, in constant memory,
 * where an item that stands for more requests (a larger weight) is likelier to be kept
 * (Efraimidis and Spirakis, algorithm A-Res). It is how a run chooses the requests it will
 * show as traces or animate: a sample of what happened, not everything, and weighted so that
 * one item that stands for a thousand requests is not drowned by a thousand that stand for one.
 *
 * With a capacity of 1, an item is kept with probability `weight / total weight`.
 */
export class WeightedReservoir<T> {
  private readonly entries: Entry<T>[] = [];
  private seenCount = 0;

  constructor(
    readonly capacity: number,
    private readonly stream: RandomStream,
  ) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(`The capacity must be a positive integer, received ${capacity}`);
    }
  }

  /** How many items were offered so far. */
  get seen(): number {
    return this.seenCount;
  }

  /** Offers an item. A weight that is not positive and finite means the item is never kept. */
  offer(item: T, weight: number): void {
    this.seenCount += 1;
    if (!(weight > 0) || !Number.isFinite(weight)) {
      return;
    }
    // 1 - u lies in (0, 1], so the logarithm is finite.
    const key = Math.exp(Math.log(1 - this.stream.nextFloat()) / weight);
    if (this.entries.length < this.capacity) {
      this.entries.push({ item, weight, key });
      return;
    }
    let lowest = 0;
    for (let index = 1; index < this.entries.length; index += 1) {
      if ((this.entries[index]?.key ?? 0) < (this.entries[lowest]?.key ?? 0)) {
        lowest = index;
      }
    }
    if (key > (this.entries[lowest]?.key ?? 0)) {
      this.entries[lowest] = { item, weight, key };
    }
  }

  /** The items kept, the likeliest first. The same stream gives the same sample. */
  samples(): WeightedSample<T>[] {
    return [...this.entries]
      .sort((a, b) => b.key - a.key)
      .map(({ item, weight }) => ({ item, weight }));
  }
}
