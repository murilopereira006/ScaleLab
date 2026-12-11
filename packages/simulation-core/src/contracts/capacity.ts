/**
 * How much of a resource exists. Infinite capacity is never implied by a missing number: a
 * resource is either bounded with a value or explicitly unbounded.
 */
export type Capacity =
  { readonly kind: "bounded"; readonly value: number } | { readonly kind: "unbounded" };

export const UNBOUNDED_CAPACITY: Capacity = { kind: "unbounded" };

export function boundedCapacity(value: number): Capacity {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(
      `A bounded capacity must be a finite, non-negative number, received ${value}`,
    );
  }
  return { kind: "bounded", value };
}

/** Fraction of the capacity in use. An unbounded resource is never loaded (0). */
export function calculateUtilization(demand: number, capacity: Capacity): number {
  if (capacity.kind === "unbounded") {
    return 0;
  }
  if (capacity.value === 0) {
    return demand > 0 ? Number.POSITIVE_INFINITY : 0;
  }
  return demand / capacity.value;
}
