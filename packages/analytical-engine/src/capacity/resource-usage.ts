import {
  calculateUtilization,
  classifyUtilization,
  type Capacity,
  type ResourceKind,
  type ResourceUsage,
} from "@scalelab/simulation-core";

/** Builds the usage record of one resource from its demand and capacity. */
export function createResourceUsage(
  resource: ResourceKind,
  demand: number,
  capacity: Capacity,
  unit: string,
): ResourceUsage {
  const utilization = calculateUtilization(demand, capacity);
  return {
    resource,
    demand,
    capacity,
    unit,
    utilization,
    status: classifyUtilization(utilization),
  };
}
