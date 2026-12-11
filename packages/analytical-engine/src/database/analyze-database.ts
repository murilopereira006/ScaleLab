import type { ResourceUsage, SimulationInput, SimulationNode } from "@scalelab/simulation-core";
import { boundedCapacity, createResourceUsage } from "@scalelab/simulation-core";
import { calculateCpuCapacity } from "../capacity";
import { analyzeCpuStation, analyzeMMc } from "../queueing";

const MILLISECONDS_PER_SECOND = 1000;

type QueryType = NonNullable<
  SimulationInput["requestClasses"][number]["steps"][number]["queryType"]
>;
export type DatabaseNode = Extract<SimulationNode, { kind: "sql-database" }>;

/** The query types a request step may declare, plus the bucket for steps that declare none. */
const QUERY_TYPE_ORDER: readonly (QueryType | "unspecified")[] = [
  "point-read",
  "range-read",
  "write",
  "unspecified",
];

/** Demand one request class step places on a database. */
export interface DatabaseStepLoad {
  readonly ratePerSecond: number;
  readonly cpuTimeMs: number;
  /** Disk operations each query performs. */
  readonly diskIops: number;
  /** How long each query keeps a connection, in milliseconds. */
  readonly connectionHoldTimeMs: number;
  readonly queryType: QueryType | null;
}

/** What one type of query costs the database in total. */
export interface QueryTypeLoad {
  readonly queryType: QueryType | "unspecified";
  readonly ratePerSecond: number;
  readonly cpuCores: number;
  readonly diskIops: number;
  /** Connections held on average by this type of query (Little's law). */
  readonly connectionsInUse: number;
}

export interface DatabaseAnalysis {
  readonly nodeId: string;
  readonly arrivalRatePerSecond: number;
  readonly byQueryType: readonly QueryTypeLoad[];
  readonly cpu: ResourceUsage;
  readonly diskIops: ResourceUsage;
  readonly connections: ResourceUsage;
  /** Mean time a query waits for a free connection, in milliseconds (Infinity when saturated). */
  readonly connectionWaitMs: number;
  /** Mean time a query waits for a core, in milliseconds (Infinity when saturated). */
  readonly cpuWaitMs: number;
}

function sumBy<T>(items: readonly T[], pick: (item: T) => number): number {
  return items.reduce((total, item) => total + pick(item), 0);
}

/**
 * Cost of the queries a database receives, broken down by type, against its three limits: the
 * connection pool, the CPU and the disk IOPS. A write that holds a connection for 10 ms and does
 * three disk operations costs far more than a point read of 2 ms and no disk, so each step of a
 * request class declares its own cost and the database only adds them up.
 */
export function analyzeDatabase(
  node: DatabaseNode,
  loads: readonly DatabaseStepLoad[],
): DatabaseAnalysis {
  const byQueryType = QUERY_TYPE_ORDER.flatMap((queryType): QueryTypeLoad[] => {
    const group = loads.filter((load) => (load.queryType ?? "unspecified") === queryType);
    if (group.length === 0) {
      return [];
    }
    return [
      {
        queryType,
        ratePerSecond: sumBy(group, (load) => load.ratePerSecond),
        cpuCores: sumBy(
          group,
          (load) => (load.ratePerSecond * load.cpuTimeMs) / MILLISECONDS_PER_SECOND,
        ),
        diskIops: sumBy(group, (load) => load.ratePerSecond * load.diskIops),
        connectionsInUse: sumBy(
          group,
          (load) => (load.ratePerSecond * load.connectionHoldTimeMs) / MILLISECONDS_PER_SECOND,
        ),
      },
    ];
  });

  const arrivalRatePerSecond = sumBy(loads, (load) => load.ratePerSecond);
  const cpuCapacity = calculateCpuCapacity(node) ?? boundedCapacity(node.cpuCores);
  const diskCapacity = boundedCapacity(
    Math.min(node.diskIops, node.resourceLimits.diskIops ?? node.diskIops),
  );

  const cpuDemand = sumBy(byQueryType, (entry) => entry.cpuCores);
  const meanCpuTimeMs =
    arrivalRatePerSecond === 0 ? 0 : (cpuDemand * MILLISECONDS_PER_SECOND) / arrivalRatePerSecond;
  const cpuWaitMs =
    cpuDemand === 0 || cpuCapacity.kind !== "bounded"
      ? 0
      : analyzeCpuStation(arrivalRatePerSecond, meanCpuTimeMs, cpuCapacity.value).meanWaitSeconds *
        MILLISECONDS_PER_SECOND;

  const holdingRate = sumBy(
    loads.filter((load) => load.connectionHoldTimeMs > 0),
    (load) => load.ratePerSecond,
  );
  const connectionsInUse = sumBy(byQueryType, (entry) => entry.connectionsInUse);
  const meanHoldMs =
    holdingRate === 0 ? 0 : (connectionsInUse * MILLISECONDS_PER_SECOND) / holdingRate;
  const connectionWaitMs =
    holdingRate === 0
      ? 0
      : analyzeMMc(holdingRate, MILLISECONDS_PER_SECOND / meanHoldMs, node.maxConnections)
          .meanWaitSeconds * MILLISECONDS_PER_SECOND;

  return {
    nodeId: node.id,
    arrivalRatePerSecond,
    byQueryType,
    cpu: createResourceUsage("cpu", cpuDemand, cpuCapacity, "cores"),
    diskIops: createResourceUsage(
      "disk-iops",
      sumBy(byQueryType, (entry) => entry.diskIops),
      diskCapacity,
      "IOPS",
    ),
    connections: createResourceUsage(
      "connections",
      connectionsInUse,
      boundedCapacity(node.maxConnections),
      "connections",
    ),
    connectionWaitMs,
    cpuWaitMs,
  };
}
