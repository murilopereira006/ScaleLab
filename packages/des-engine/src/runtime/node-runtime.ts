import {
  calculateConcurrencySlots,
  calculateCpuCapacity,
  calculateWaitingRoom,
  type RandomStream,
  type RandomStreams,
  type SimulationNode,
} from "@scalelab/simulation-core";
import type { VirtualClock } from "../clock/virtual-clock";
import { BoundedFifoQueue } from "../queues/bounded-fifo-queue";
import { ResourcePool } from "../resources/resource-pool";
import { CacheRuntime } from "../cache/cache-runtime";
import type { ProcessorSharingPool } from "../host/processor-sharing-pool";
import { CpuStation } from "./cpu-station";
import type { HostRuntime } from "./host-runtime";
import type { CallRecord } from "./records";

/** What one node owns while a run is in progress. */
export interface NodeRuntime {
  /** The settings of the node now: a run that is scaled changes them. */
  node: SimulationNode;
  /** True for a replica that was taken away: it serves what it holds and takes nothing new. */
  retired: boolean;
  /** Cores, for nodes that run code. */
  readonly cpu: CpuStation | null;
  /** Concurrency slots, for nodes that limit how many requests are in progress. */
  readonly slots: ResourcePool | null;
  /** Calls waiting for a slot; when full, new calls are rejected. */
  readonly slotQueue: BoundedFifoQueue<CallRecord> | null;
  /** The server this node is nested in, whose CPU it shares with the other nested nodes. */
  readonly host: HostRuntime | null;
  /** Database connections, for nodes that have a pool. */
  readonly connections: ResourcePool | null;
  /** Calls waiting for a connection; when full, new calls are rejected. */
  readonly connectionQueue: BoundedFifoQueue<CallRecord> | null;
  /** The disk of a node that is not nested in a server, shared by its own queries. */
  disk: ProcessorSharingPool | null;
  /** Operations per second the node's own disk does. */
  readonly diskIops: number;
  /** How long calls spent at the node, by query type, for databases. */
  readonly queryStats: Map<string, { count: number; totalMs: number }>;
  connectionWaits: number;
  connectionWaitTotalMs: number;
  /** The hit ratio model, for caches. */
  readonly cache: CacheRuntime | null;
  /** Draws why a lookup missed (a stream of its own, so the hit draws are not disturbed). */
  readonly cacheCauseStream: RandomStream;
  /** Draws whether a lookup hits (a stream of its own, so service times are not disturbed). */
  readonly cacheStream: RandomStream;
  /** The random stream of this node, from which its service times are drawn. */
  readonly stream: RandomStream;
  /** Whether the load balancer sends calls to this replica: it follows the health checks. */
  routable: boolean;
  /** Failures the node is down for at the moment: its own and those of the server it is in. */
  downDepth: number;
  /** When the node last went down, while it is down. */
  downSinceMs: number;
  /** Time the node has been down so far, in milliseconds. */
  downtimeMs: number;
  /** Calls refused because the node was down. */
  refusals: number;
  arrivals: number;
  rejections: number;
  /** Calls whose work at the node is done, and the time they spent there in total. */
  completedCalls: number;
  sojournTotalMs: number;
  /** Calls dropped because their client had given up before they were served. */
  expired: number;
  /** CPU work done for requests whose client had already given up, in core-milliseconds. */
  wastedCpuMs: number;
}

/**
 * One replica of a node as a node of its own: a share of the cores and the caps, and its own slots
 * and waiting room. Nodes without replicas are returned as they are.
 */
export function replicaView(node: SimulationNode): SimulationNode {
  if (node.kind !== "application-server" && node.kind !== "worker") {
    return node;
  }
  const cap = node.resourceLimits.cpuCores;
  return {
    ...node,
    replicas: 1,
    resourceLimits: {
      ...node.resourceLimits,
      ...(cap === undefined ? {} : { cpuCores: cap / node.replicas }),
    },
  };
}

export function createNodeRuntime(
  node: SimulationNode,
  clock: VirtualClock,
  streams: RandomStreams,
  hosts: ReadonlyMap<string, HostRuntime>,
  warmCaches: boolean,
  connectionQueueCapacity: number,
): NodeRuntime {
  const cpuCapacity = calculateCpuCapacity(node);
  const slotCapacity = calculateConcurrencySlots(node);
  const waitingRoom = calculateWaitingRoom(node);
  return {
    node,
    // A physical server has no work of its own: its cores are shared by the nodes nested in it.
    cpu:
      node.kind !== "physical-server" && cpuCapacity?.kind === "bounded"
        ? new CpuStation(cpuCapacity.value, clock)
        : null,
    slots: slotCapacity?.kind === "bounded" ? new ResourcePool(slotCapacity.value, clock) : null,
    slotQueue: waitingRoom === null ? null : new BoundedFifoQueue<CallRecord>(waitingRoom, clock),
    host: node.hostId === null ? null : (hosts.get(node.hostId) ?? null),
    connections: node.kind === "sql-database" ? new ResourcePool(node.maxConnections, clock) : null,
    connectionQueue:
      node.kind === "sql-database"
        ? new BoundedFifoQueue<CallRecord>(connectionQueueCapacity, clock)
        : null,
    disk: null,
    diskIops:
      node.kind === "sql-database"
        ? Math.min(node.diskIops, node.resourceLimits.diskIops ?? node.diskIops)
        : 0,
    queryStats: new Map(),
    connectionWaits: 0,
    connectionWaitTotalMs: 0,
    cache: node.kind === "cache" ? new CacheRuntime(node, warmCaches) : null,
    cacheStream: streams.stream(`cache:${node.id}`),
    cacheCauseStream: streams.stream(`cache-cause:${node.id}`),
    stream: streams.stream(`service:${node.id}`),
    routable: true,
    retired: false,
    downDepth: 0,
    downSinceMs: 0,
    downtimeMs: 0,
    refusals: 0,
    arrivals: 0,
    rejections: 0,
    completedCalls: 0,
    sojournTotalMs: 0,
    expired: 0,
    wastedCpuMs: 0,
  };
}
