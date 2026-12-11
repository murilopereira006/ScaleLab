import {
  GraphIndex,
  ValidationError,
  boundedCapacity,
  calculateCacheNetworkDemand,
  calculateConcurrencySlots,
  calculateCpuCapacity,
  calculateWaitingRoom,
  classifyUtilization,
  createResourceUsage,
  detectBottleneck,
  summarizeNodeStatus,
  validateSimulationInput,
  type CallTreeStep,
  type EngineInfo,
  type ResourceUsage,
  type SimulationEngine,
  type SimulationInput,
  type SimulationNode,
} from "@scalelab/simulation-core";
import { analyzeAsyncPath } from "../async";
import { solveCacheFlow } from "../cache";
import { analyzeDatabase, type DatabaseAnalysis } from "../database";
import { calculateHoldTimes, type ClassFlow, type StepTiming } from "../flow";
import {
  analyzeHostContention,
  applyHostSlowdown,
  stretchServiceTime,
  type HostContention,
  type NodeSharedDemand,
} from "../host";
import { calculateReplicaShares, type AnalyticalOptions } from "../balancing/replica-shares";
import { analyzeCpuStation, analyzeMMcK } from "../queueing";
import type {
  AnalyticalAsyncPath,
  AnalyticalClassMetrics,
  AnalyticalNodeMetrics,
  AnalyticalResult,
} from "./analytical-result";
import { calculateHeadroom } from "./bottleneck";

const MILLISECONDS_PER_SECOND = 1000;
const MAX_SLOT_ITERATIONS = 50;
const SLOT_TOLERANCE = 1e-9;

/** Version of the engine and of each model it uses. Bump the matching entry when results change. */
export const ANALYTICAL_ENGINE_INFO: EngineInfo = {
  name: "analytical",
  version: "1.1.0",
  modelVersions: {
    queueing: "1",
    flow: "1",
    cache: "1",
    hostContention: "1",
    loadBalancing: "1",
    database: "1",
    asyncPath: "1",
  },
};

interface StepRecord {
  readonly classIndex: number;
  readonly stepIndex: number;
  readonly nodeId: string;
  readonly ratePerSecond: number;
  readonly cpuTimeMs: number;
  readonly diskIops: number;
  readonly connectionHoldTimeMs: number;
  readonly queryType: DatabaseNodeLoad["queryType"];
}

type DatabaseNodeLoad = Parameters<typeof analyzeDatabase>[1][number];

/** Demand times duration, without turning "zero rate times infinite time" into NaN. */
function multiply(rate: number, value: number): number {
  return rate === 0 ? 0 : rate * value;
}

function weightedMean(
  records: readonly StepRecord[],
  pick: (record: StepRecord) => number,
): number {
  const total = records.reduce((sum, record) => sum + record.ratePerSecond, 0);
  if (total === 0) {
    return 0;
  }
  return (
    records.reduce((sum, record) => sum + multiply(record.ratePerSecond, pick(record)), 0) / total
  );
}

/** Applies the slowdown of a shared host to a usage: it cannot be less loaded than its host. */
function adjustForHost(usage: ResourceUsage, hostSlowdown: number): ResourceUsage {
  const utilization = applyHostSlowdown(usage.utilization, hostSlowdown);
  return { ...usage, utilization, status: classifyUtilization(utilization) };
}

function collectRecords(input: SimulationInput, flows: readonly ClassFlow[]): StepRecord[] {
  return flows.flatMap((classFlow, classIndex) =>
    classFlow.steps.flatMap((step) => {
      const requestStep = input.requestClasses[classIndex]?.steps[step.index];
      return requestStep === undefined
        ? []
        : [
            {
              classIndex,
              stepIndex: step.index,
              nodeId: step.nodeId,
              ratePerSecond: step.arrivalRatePerSecond,
              cpuTimeMs: requestStep.cpuTimeMs,
              diskIops: requestStep.diskIops,
              connectionHoldTimeMs: requestStep.connectionHoldTimeMs,
              queryType: requestStep.queryType ?? null,
            },
          ];
    }),
  );
}

function groupByNode(records: readonly StepRecord[]): Map<string, StepRecord[]> {
  const grouped = new Map<string, StepRecord[]>();
  for (const record of records) {
    grouped.set(record.nodeId, [...(grouped.get(record.nodeId) ?? []), record]);
  }
  return grouped;
}

interface NodeTimes {
  /** Mean wait for a CPU core at the node, in milliseconds. */
  readonly cpuWaitMs: number;
  /** Mean wait for a free connection (databases), in milliseconds. */
  readonly connectionWaitMs: number;
  /** Mean wait for a concurrency slot before starting, in milliseconds. */
  readonly slotWaitMs: number;
  readonly rejectionProbability: number;
  /** Mean time a request keeps its slot, in milliseconds. */
  readonly meanHoldMs: number;
  readonly slotQueueLength: number;
}

const NO_WAITS: NodeTimes = {
  cpuWaitMs: 0,
  connectionWaitMs: 0,
  slotWaitMs: 0,
  rejectionProbability: 0,
  meanHoldMs: 0,
  slotQueueLength: 0,
};

/**
 * Analyzes an architecture at the peak of its workload and returns where each resource stands,
 * which one limits the system and how long requests take.
 *
 * The method, in order: (1) split the workload over the request class paths, stopping the flow
 * at caches according to their hit ratio; (2) work out how loaded the shared hosts are; (3) model
 * the CPU of each node as an M/M/c queue and each database pool, then the time every step takes;
 * (4) add up how long each request keeps its concurrency slot, waiting for dependencies included,
 * which gives the slot demand (Little's law) and the rejections of a bounded queue (M/M/c/K);
 * (5) model the asynchronous path behind each queue. Slot waits depend on hold times, which
 * depend on the slot waits of the components called, so (3) and (4) are repeated until stable.
 *
 * @throws ValidationError when the input refers to things that do not exist.
 * @throws ExecutionError when a model is too large to evaluate.
 */
export function analyzeArchitecture(
  input: SimulationInput,
  options: AnalyticalOptions = {},
): AnalyticalResult {
  const referenceIssues = validateSimulationInput(input);
  if (referenceIssues.length > 0) {
    throw new ValidationError("The simulation input is inconsistent", referenceIssues);
  }

  const graph = new GraphIndex(input);
  const cacheFlow = solveCacheFlow(input, graph);
  const { flow } = cacheFlow;
  const records = collectRecords(input, flow.classes);
  const recordsByNode = groupByNode(records);
  const nodeRate = (nodeId: string): number => flow.nodeArrivalRates.get(nodeId) ?? 0;

  // Shared hosts: demand that nested nodes place on the CPU, disk and network of their server.
  const sharedDemands: NodeSharedDemand[] = input.nodes.map((node) => {
    const nodeRecords = recordsByNode.get(node.id) ?? [];
    const cache = cacheFlow.caches.get(node.id);
    return {
      nodeId: node.id,
      cpuCores: nodeRecords.reduce(
        (sum, record) =>
          sum + multiply(record.ratePerSecond, record.cpuTimeMs) / MILLISECONDS_PER_SECOND,
        0,
      ),
      diskIops: nodeRecords.reduce(
        (sum, record) => sum + multiply(record.ratePerSecond, record.diskIops),
        0,
      ),
      networkBitsPerSecond:
        node.kind === "cache" && cache !== undefined
          ? calculateCacheNetworkDemand(
              cache.lookupRatePerSecond,
              cache.hitRatio,
              node.itemSizeBytes,
            )
          : 0,
    };
  });
  const hosts: HostContention[] = input.nodes.flatMap((node) => {
    const contention = analyzeHostContention(node, input.nodes, sharedDemands);
    return contention === null ? [] : [contention];
  });
  const slowdownOf = (node: SimulationNode): number =>
    node.hostId === null ? 1 : (hosts.find((host) => host.hostId === node.hostId)?.slowdown ?? 1);

  // Databases: cost by query type, connection pool and disk.
  const databases = new Map<string, DatabaseAnalysis>();
  for (const node of input.nodes) {
    if (node.kind === "sql-database") {
      databases.set(
        node.id,
        analyzeDatabase(
          node,
          (recordsByNode.get(node.id) ?? []).map((record) => ({
            ratePerSecond: record.ratePerSecond,
            cpuTimeMs: record.cpuTimeMs,
            diskIops: record.diskIops,
            connectionHoldTimeMs: record.connectionHoldTimeMs,
            queryType: record.queryType,
          })),
        ),
      );
    }
  }

  // Nodes balanced replica by replica are analyzed as one station per replica.
  const sharesOf = (node: SimulationNode): number[] | null =>
    calculateReplicaShares(node, input, flow.classes, options);

  // CPU waits of application servers and workers.
  const cpuWaitByNode = new Map<string, number>();
  for (const node of input.nodes) {
    if (node.kind === "application-server" || node.kind === "worker") {
      const nodeRecords = recordsByNode.get(node.id) ?? [];
      const capacity = calculateCpuCapacity(node);
      const meanCpuMs = stretchServiceTime(
        weightedMean(nodeRecords, (record) => record.cpuTimeMs),
        slowdownOf(node),
      );
      const shares = sharesOf(node);
      cpuWaitByNode.set(
        node.id,
        capacity?.kind !== "bounded" || meanCpuMs === 0 || nodeRate(node.id) === 0
          ? 0
          : (shares ?? [1]).reduce(
              (wait, share) =>
                wait +
                share *
                  analyzeCpuStation(
                    nodeRate(node.id) * share,
                    meanCpuMs,
                    capacity.value / (shares?.length ?? 1),
                  ).meanWaitSeconds *
                  MILLISECONDS_PER_SECOND,
              0,
            ),
      );
    }
  }

  const nodesById = new Map(input.nodes.map((node) => [node.id, node] as const));
  let slotWaitByNode = new Map<string, number>();
  let holdTimes: number[][] = [];
  let nodeTimes = new Map<string, NodeTimes>();

  for (let round = 0; round < MAX_SLOT_ITERATIONS; round += 1) {
    // Time of each step and hold time of each slot, given the current slot waits.
    holdTimes = flow.classes.map((classFlow, classIndex) => {
      const timings: StepTiming[] = classFlow.steps.map((step) => {
        const requestStep = input.requestClasses[classIndex]?.steps[step.index];
        const node = nodesById.get(step.nodeId);
        const cpuTimeMs = stretchServiceTime(
          requestStep?.cpuTimeMs ?? 0,
          node === undefined ? 1 : slowdownOf(node),
        );
        const database = databases.get(step.nodeId);
        const ownTimeMs =
          database === undefined
            ? cpuTimeMs + (cpuWaitByNode.get(step.nodeId) ?? 0)
            : Math.max(cpuTimeMs, requestStep?.connectionHoldTimeMs ?? 0) +
              database.cpuWaitMs +
              database.connectionWaitMs;
        return {
          ownTimeMs,
          probabilityGivenParent: step.probabilityGivenParent,
          queueingDelayMs: slotWaitByNode.get(step.nodeId) ?? 0,
        };
      });
      return calculateHoldTimes(classFlow.tree, timings);
    });

    // Slot queue of every application server, from its mean hold time.
    const nextSlotWaits = new Map<string, number>();
    nodeTimes = new Map();
    for (const node of input.nodes) {
      const nodeRecords = recordsByNode.get(node.id) ?? [];
      const meanHoldMs = weightedMean(
        nodeRecords,
        (record) => holdTimes[record.classIndex]?.[record.stepIndex] ?? 0,
      );
      const database = databases.get(node.id);
      const base: NodeTimes = {
        ...NO_WAITS,
        cpuWaitMs: cpuWaitByNode.get(node.id) ?? database?.cpuWaitMs ?? 0,
        connectionWaitMs: database?.connectionWaitMs ?? 0,
        meanHoldMs,
      };
      const slots = calculateConcurrencySlots(node);
      const waitingRoom = calculateWaitingRoom(node);
      if (
        node.kind === "application-server" &&
        slots?.kind === "bounded" &&
        waitingRoom !== null &&
        nodeRate(node.id) > 0 &&
        meanHoldMs > 0 &&
        Number.isFinite(meanHoldMs)
      ) {
        const shares = sharesOf(node) ?? [1];
        const models = shares.map((share) => ({
          share,
          model: analyzeMMcK(
            nodeRate(node.id) * share,
            MILLISECONDS_PER_SECOND / meanHoldMs,
            slots.value / shares.length,
            (slots.value + waitingRoom) / shares.length,
          ),
        }));
        const slotWaitMs = models.reduce(
          (wait, { share, model }) =>
            wait + share * model.meanWaitSeconds * MILLISECONDS_PER_SECOND,
          0,
        );
        nextSlotWaits.set(node.id, slotWaitMs);
        nodeTimes.set(node.id, {
          ...base,
          slotWaitMs,
          rejectionProbability: models.reduce(
            (blocked, { share, model }) => blocked + share * model.blockingProbability,
            0,
          ),
          slotQueueLength: models.reduce((length, { model }) => length + model.meanQueueLength, 0),
        });
      } else {
        nodeTimes.set(node.id, base);
      }
    }

    const largestChange = [...nextSlotWaits].reduce((largest, [nodeId, wait]) => {
      const previous = slotWaitByNode.get(nodeId) ?? 0;
      return Math.max(
        largest,
        Number.isFinite(wait) && Number.isFinite(previous)
          ? Math.abs(wait - previous)
          : wait === previous
            ? 0
            : Number.POSITIVE_INFINITY,
      );
    }, 0);
    slotWaitByNode = nextSlotWaits;
    if (largestChange < SLOT_TOLERANCE) {
      break;
    }
  }

  // Asynchronous paths behind each queue.
  const asyncPaths: AnalyticalAsyncPath[] = [];
  const asyncResourceByQueue = new Map<string, ResourceUsage>();
  for (const node of input.nodes) {
    if (node.kind !== "message-queue") {
      continue;
    }
    const jobRecords = flow.classes.flatMap((classFlow, classIndex) =>
      classFlow.tree.flatMap((entry: CallTreeStep) => {
        const parent = entry.parentIndex === null ? undefined : classFlow.tree[entry.parentIndex];
        const isJob = entry.isAsynchronous && parent?.nodeId === node.id;
        return isJob
          ? records.filter(
              (record) => record.classIndex === classIndex && record.stepIndex === entry.index,
            )
          : [];
      }),
    );
    const workerId = jobRecords[0]?.nodeId ?? null;
    const worker = workerId === null ? undefined : nodesById.get(workerId);
    const workerRecords = jobRecords.filter((record) => record.nodeId === workerId);
    const workerCpu = worker === undefined ? null : calculateCpuCapacity(worker);
    const workerSlots = worker === undefined ? null : calculateConcurrencySlots(worker);
    const path = analyzeAsyncPath({
      maxMessages: node.maxMessages,
      retentionMs: node.retentionMs,
      publishRatePerSecond: nodeRate(node.id),
      workerSlots: workerSlots?.kind === "bounded" ? workerSlots.value : null,
      jobHoldTimeMs: weightedMean(
        workerRecords,
        (record) => holdTimes[record.classIndex]?.[record.stepIndex] ?? 0,
      ),
      workerCores: workerCpu?.kind === "bounded" ? workerCpu.value : 0,
      jobCpuTimeMs: weightedMean(workerRecords, (record) => record.cpuTimeMs),
    });
    asyncPaths.push({ ...path, queueNodeId: node.id, workerNodeId: workerId });
    asyncResourceByQueue.set(node.id, path.queue);
  }

  // Per node metrics.
  const nodeMetrics: AnalyticalNodeMetrics[] = input.nodes.map((node) => {
    const slowdown = slowdownOf(node);
    const nodeRecords = recordsByNode.get(node.id) ?? [];
    const times = nodeTimes.get(node.id) ?? NO_WAITS;
    const resources: ResourceUsage[] = [];

    const cpuCapacity = calculateCpuCapacity(node);
    const slots = calculateConcurrencySlots(node);
    if (node.kind === "application-server" || node.kind === "worker") {
      const cpuDemand = nodeRecords.reduce(
        (sum, record) =>
          sum + multiply(record.ratePerSecond, record.cpuTimeMs) / MILLISECONDS_PER_SECOND,
        0,
      );
      if (cpuCapacity !== null) {
        resources.push(
          adjustForHost(createResourceUsage("cpu", cpuDemand, cpuCapacity, "cores"), slowdown),
        );
      }
      if (slots !== null) {
        const slotDemand = nodeRecords.reduce(
          (sum, record) =>
            sum +
            multiply(record.ratePerSecond, holdTimes[record.classIndex]?.[record.stepIndex] ?? 0) /
              MILLISECONDS_PER_SECOND,
          0,
        );
        resources.push(createResourceUsage("concurrency", slotDemand, slots, "slots"));
      }
      const waitingRoom = calculateWaitingRoom(node);
      if (waitingRoom !== null && waitingRoom > 0) {
        resources.push(
          createResourceUsage(
            "queue",
            times.slotQueueLength,
            boundedCapacity(waitingRoom),
            "requests",
          ),
        );
      }
    }
    const database = databases.get(node.id);
    if (database !== undefined) {
      resources.push(
        adjustForHost(database.cpu, slowdown),
        adjustForHost(database.diskIops, slowdown),
        database.connections,
      );
    }
    const queueUsage = asyncResourceByQueue.get(node.id);
    if (queueUsage !== undefined) {
      resources.push(queueUsage);
    }
    const hostContention = hosts.find((host) => host.hostId === node.id);
    if (hostContention !== undefined) {
      resources.push(...hostContention.pools);
    }

    return {
      nodeId: node.id,
      arrivalRatePerSecond:
        node.kind === "load-balancer"
          ? (flow.loadBalancerRates.get(node.id) ?? 0)
          : nodeRate(node.id),
      resources,
      ...summarizeNodeStatus(resources),
      rejectionProbability: times.rejectionProbability,
      slotWaitMs: times.slotWaitMs,
      hostSlowdown: slowdown,
    };
  });

  // Per class metrics.
  const classMetrics: AnalyticalClassMetrics[] = flow.classes.map((classFlow, classIndex) => {
    const requestClass = input.requestClasses[classIndex];
    const root = classFlow.tree[0];
    const rootHold = holdTimes[classIndex]?.[0] ?? 0;
    const latency =
      root === undefined
        ? 0
        : root.routeLatencyMs + (slotWaitByNode.get(root.nodeId) ?? 0) + rootHold;
    const clientTimeoutMs = requestClass?.clientTimeoutMs ?? 0;
    return {
      requestClassId: classFlow.requestClassId,
      arrivalRatePerSecond: classFlow.arrivalRatePerSecond,
      meanLatencyMs: latency,
      exceedsClientTimeout: latency > clientTimeoutMs,
      clientTimeoutMs,
    };
  });

  const bottleneck = detectBottleneck(nodeMetrics);
  return {
    engine: ANALYTICAL_ENGINE_INFO,
    kind: "analytical",
    operatingRatePerSecond: flow.operatingRatePerSecond,
    nodes: nodeMetrics,
    classes: classMetrics,
    bottleneck,
    headroom: calculateHeadroom(flow.operatingRatePerSecond, bottleneck),
    caches: [...cacheFlow.caches.values()],
    databases: [...databases.values()],
    asyncPaths,
    hosts,
    isConverged: cacheFlow.converged,
  };
}

/** The analytical engine behind the common engine contract. */
export function createAnalyticalEngine(
  options: AnalyticalOptions = {},
): SimulationEngine<AnalyticalResult> {
  return { info: ANALYTICAL_ENGINE_INFO, run: (input) => analyzeArchitecture(input, options) };
}
