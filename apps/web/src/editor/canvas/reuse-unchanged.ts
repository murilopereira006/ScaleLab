import type { Edge } from "@xyflow/react";
import { useEffect, useId, useMemo } from "react";
import type { ArchitectureFlowNode } from "../nodes";

/**
 * Gives back the previous object for every item that did not change, and the new one for the
 * rest. React Flow only redoes the work of an element whose object is a different one, so
 * keeping the identity of what stayed the same is what lets a drag, a selection or a measurement
 * touch only the elements it concerns, however large the diagram is.
 */
export function reuseUnchanged<T extends { readonly id: string }>(
  previous: ReadonlyMap<string, T>,
  next: readonly T[],
  isSame: (before: T, after: T) => boolean,
): T[] {
  return next.map((item) => {
    const before = previous.get(item.id);
    return before !== undefined && isSame(before, item) ? before : item;
  });
}

function sameShallow(before: object | undefined, after: object | undefined): boolean {
  if (before === after) {
    return true;
  }
  if (before === undefined || after === undefined) {
    return false;
  }
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    const left = (before as Readonly<Record<string, unknown>>)[key];
    const right = (after as Readonly<Record<string, unknown>>)[key];
    if (left !== right && !(isRecord(left) && isRecord(right) && sameShallow(left, right))) {
      return false;
    }
  }
  return true;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSameFlowNode(before: ArchitectureFlowNode, after: ArchitectureFlowNode): boolean {
  return (
    before.type === after.type &&
    before.parentId === after.parentId &&
    before.selected === after.selected &&
    before.dragging === after.dragging &&
    before.position.x === after.position.x &&
    before.position.y === after.position.y &&
    before.measured?.width === after.measured?.width &&
    before.measured?.height === after.measured?.height &&
    sameShallow(before.style, after.style) &&
    sameShallow(before.data, after.data)
  );
}

export function isSameFlowEdge(before: Edge, after: Edge): boolean {
  return (
    before.source === after.source &&
    before.sourceHandle === after.sourceHandle &&
    before.target === after.target &&
    before.targetHandle === after.targetHandle &&
    before.label === after.label &&
    before.className === after.className &&
    before.selected === after.selected
  );
}

/** What each list kept the last time, by the identity of the component that owns the list. */
const previousByOwner = new Map<string, ReadonlyMap<string, unknown>>();

/**
 * The list of elements, with the previous object kept for each one that did not change. It is
 * recomputed only when `items` is a different array. What it keeps is outside React's state on
 * purpose: it is a cache of objects, not something the page shows.
 */
export function useReusedList<T extends { readonly id: string }>(
  items: readonly T[],
  isSame: (before: T, after: T) => boolean,
): T[] {
  const owner = useId();
  useEffect(
    () => () => {
      previousByOwner.delete(owner);
    },
    [owner],
  );
  return useMemo(() => {
    const previous = (previousByOwner.get(owner) ?? new Map<string, T>()) as ReadonlyMap<string, T>;
    const next = reuseUnchanged(previous, items, isSame);
    previousByOwner.set(owner, new Map(next.map((item) => [item.id, item])));
    return next;
  }, [items, isSame, owner]);
}
