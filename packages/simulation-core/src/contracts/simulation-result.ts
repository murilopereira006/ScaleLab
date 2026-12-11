import type { Capacity } from "./capacity";
import type { EngineInfo } from "./engine";

/** Kinds of resource a node can run out of. Each is modeled separately. */
export const RESOURCE_KINDS = [
  "cpu",
  "concurrency",
  "connections",
  "disk-iops",
  "memory",
  "network",
  "queue",
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

/** How loaded a resource or a node is. */
export const UTILIZATION_STATUSES = ["idle", "ok", "high", "saturated"] as const;
export type UtilizationStatus = (typeof UTILIZATION_STATUSES)[number];

/** Utilization from which a resource is reported as high (the planner also uses it). */
export const HIGH_UTILIZATION_THRESHOLD = 0.7;
/** Utilization from which a resource can no longer keep up with its demand. */
export const SATURATION_THRESHOLD = 1;

export function classifyUtilization(utilization: number): UtilizationStatus {
  if (utilization <= 0) {
    return "idle";
  }
  if (utilization >= SATURATION_THRESHOLD) {
    return "saturated";
  }
  return utilization >= HIGH_UTILIZATION_THRESHOLD ? "high" : "ok";
}

/** How much of one resource of one node is used. */
export interface ResourceUsage {
  readonly resource: ResourceKind;
  readonly demand: number;
  readonly capacity: Capacity;
  /** Unit of `demand` and `capacity`, for example "cores" or "IOPS". */
  readonly unit: string;
  /** Demand divided by capacity. Above 1 the resource cannot keep up. */
  readonly utilization: number;
  readonly status: UtilizationStatus;
}

export interface NodeMetrics {
  readonly nodeId: string;
  /** Requests per second reaching the node, including asynchronous jobs. */
  readonly arrivalRatePerSecond: number;
  readonly resources: readonly ResourceUsage[];
  /** The most loaded resource, or null when the node uses none. */
  readonly worstResource: ResourceKind | null;
  readonly status: UtilizationStatus;
}

export interface ClassMetrics {
  readonly requestClassId: string;
  readonly arrivalRatePerSecond: number;
}

export interface BottleneckReport {
  readonly nodeId: string;
  readonly resource: ResourceKind;
  readonly utilization: number;
}

/** What every engine reports, whatever its method. */
export interface EngineResult {
  readonly engine: EngineInfo;
  readonly kind: "analytical" | "discrete-event" | "hybrid";
  /** Requests per second the analysis or run is based on. */
  readonly operatingRatePerSecond: number;
  readonly nodes: readonly NodeMetrics[];
  readonly classes: readonly ClassMetrics[];
  readonly bottleneck: BottleneckReport | null;
}
