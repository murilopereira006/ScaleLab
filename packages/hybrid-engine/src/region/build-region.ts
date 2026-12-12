import {
  analyzeArchitecture,
  analyzeCpuStation,
  type AnalyticalResult,
} from "@scalelab/analytical-engine";
import { scaleProfile } from "@scalelab/des-engine";
import {
  GraphIndex,
  RandomStreams,
  buildCallTree,
  calculateCpuCapacity,
  generateArrivalTimes,
  type CallTreeStep,
  type SimulationInput,
  type SimulationNode,
} from "@scalelab/simulation-core";
import type { ModePlan } from "../planner/mode-planner";

const MILLISECONDS_PER_SECOND = 1000;

/** How a request class is split between the fluid part and the discrete region. */
export interface ClassSplit {
  readonly classIndex: number;
  /** Index of the first step that is simulated request by request, or null when there is none. */
  readonly firstDiscreteStep: number | null;
  /** Steps run by the discrete region: the discrete ones and everything they call. */
  readonly regionSteps: readonly number[];
  /** Share of the requests that get as far as the region (fluid caches before it let some go). */
  readonly entryProbability: number;
  readonly tree: readonly CallTreeStep[];
}

export interface Region {
  /** The architecture as the discrete region sees it. Fluid nodes it calls are delay stations. */
  readonly input: SimulationInput;
  readonly splits: readonly ClassSplit[];
  /** Mean time at the node of each fluid step the region calls, in milliseconds. */
  readonly delayStations: ReadonlyMap<string, number>;
}

/** What a fluid node costs a call, in milliseconds: its own time, from the analytical models. */
export function fluidStepTimeMs(
  node: SimulationNode,
  cpuTimeMs: number,
  connectionHoldTimeMs: number,
  analysis: AnalyticalResult,
): number {
  const metrics = analysis.nodes.find((entry) => entry.nodeId === node.id);
  const slowdown = metrics?.hostSlowdown ?? 1;
  if (node.kind === "sql-database") {
    const database = analysis.databases.find((entry) => entry.nodeId === node.id);
    return (
      Math.max(cpuTimeMs * slowdown, connectionHoldTimeMs) +
      (database?.cpuWaitMs ?? 0) +
      (database?.connectionWaitMs ?? 0)
    );
  }
  if (node.kind === "application-server" || node.kind === "worker") {
    const cores = calculateCpuCapacity(node);
    const rate = metrics?.arrivalRatePerSecond ?? 0;
    const cpuWaitMs =
      cores?.kind === "bounded" && rate > 0 && cpuTimeMs > 0
        ? analyzeCpuStation(rate, cpuTimeMs * slowdown, cores.value).meanWaitSeconds *
          MILLISECONDS_PER_SECOND
        : 0;
    return (
      cpuTimeMs * slowdown +
      (Number.isFinite(cpuWaitMs) ? cpuWaitMs : 0) +
      (metrics?.slotWaitMs ?? 0)
    );
  }
  return cpuTimeMs;
}

/** Where a class goes in the region: the places of the ones it has already, then the others as they come. */
function placeOf(classId: string, order: readonly string[]): number {
  const index = order.indexOf(classId);
  return index < 0 ? order.length : index;
}

function isDescendantOfDiscrete(
  tree: readonly CallTreeStep[],
  index: number,
  isDiscrete: (stepIndex: number) => boolean,
): boolean {
  for (
    let parent = tree[index]?.parentIndex ?? null;
    parent !== null;
    parent = tree[parent]?.parentIndex ?? null
  ) {
    if (isDiscrete(parent)) {
      return true;
    }
  }
  return false;
}

/**
 * Cuts the architecture into what is simulated request by request and what is not. Each request
 * class is split at its first discrete step: before it, steps are fluid; from it on, the region
 * runs the discrete steps and everything they call. A fluid node called from the region becomes
 * a delay station (a node with no queue), whose delay is the time the analytical models give it,
 * weighted by the chance that a fluid cache above it lets the call through.
 */
export function buildRegion(
  input: SimulationInput,
  plan: ModePlan,
  analysis: AnalyticalResult = analyzeArchitecture(input),
  /** Classes the region already has, in their order: they keep their places and others go after. */
  classOrder: readonly string[] = [],
): Region {
  const graph = new GraphIndex(input);
  const clientIds = input.nodes
    .filter((node) => node.kind === "traffic-generator")
    .map((node) => node.id);
  const nodesById = new Map(input.nodes.map((node) => [node.id, node] as const));
  const hitRatio = new Map(analysis.caches.map((cache) => [cache.nodeId, cache.hitRatio] as const));
  const delayStations = new Map<string, number>();
  const usedAsDelay = new Set<string>();

  const splits: ClassSplit[] = [];
  const regionClasses = input.requestClasses.flatMap((requestClass, classIndex) => {
    const tree = buildCallTree(requestClass.steps, graph, clientIds);
    const isDiscrete = (stepIndex: number): boolean =>
      plan.modes.get(requestClass.steps[stepIndex]?.nodeId ?? "") === "discrete";
    const first = requestClass.steps.findIndex((_, index) => isDiscrete(index));
    if (first < 0) {
      splits.push({
        classIndex,
        firstDiscreteStep: null,
        regionSteps: [],
        entryProbability: 0,
        tree,
      });
      return [];
    }
    const regionSteps = requestClass.steps.flatMap((_, index) =>
      index >= first && (isDiscrete(index) || isDescendantOfDiscrete(tree, index, isDiscrete))
        ? [index]
        : [],
    );
    // A fluid cache above the region lets only the misses through to it.
    const entryProbability = requestClass.steps
      .slice(0, first)
      .reduce(
        (product, step) =>
          nodesById.get(step.nodeId)?.kind === "cache"
            ? product * (1 - (hitRatio.get(step.nodeId) ?? 0))
            : product,
        1,
      );
    let passing = 1;
    const steps = regionSteps.map((index) => {
      const step = requestClass.steps[index];
      const node = nodesById.get(step?.nodeId ?? "");
      if (step === undefined || node === undefined || isDiscrete(index)) {
        return step;
      }
      // A fluid step inside the region: a delay station, weighted by the chance it is reached.
      const delay = fluidStepTimeMs(node, step.cpuTimeMs, step.connectionHoldTimeMs, analysis);
      usedAsDelay.add(node.id);
      delayStations.set(node.id, delay);
      const weighted = {
        ...step,
        cpuTimeMs: delay * passing,
        diskIops: 0,
        connectionHoldTimeMs: 0,
      };
      if (node.kind === "cache") {
        passing *= 1 - (hitRatio.get(node.id) ?? 0);
      }
      return weighted;
    });
    splits.push({ classIndex, firstDiscreteStep: first, regionSteps, entryProbability, tree });
    return [
      {
        ...requestClass,
        steps: steps.flatMap((step) => (step === undefined ? [] : [step])),
      },
    ];
  });

  const regionInput: SimulationInput = {
    ...input,
    nodes: input.nodes.map((node): SimulationNode =>
      usedAsDelay.has(node.id)
        ? {
            id: node.id,
            name: node.name,
            hostId: null,
            resourceLimits: {},
            kind: "load-balancer",
            strategy: "round-robin",
          }
        : node,
    ),
    requestClasses:
      regionClasses.length === 0
        ? input.requestClasses
        : [...regionClasses].sort((a, b) => placeOf(a.id, classOrder) - placeOf(b.id, classOrder)),
    workload: {
      ...input.workload,
      classMix: input.workload.classMix.filter((share) =>
        regionClasses.some((requestClass) => requestClass.id === share.requestClassId),
      ),
    },
  };
  return { input: regionInput, splits, delayStations };
}

/**
 * Arrivals of the region, class by class: the requests that get as far as the first discrete
 * step, as a stream of their own named after the class, so that changing the architecture does
 * not change them.
 */
export function createRegionArrivals(
  input: SimulationInput,
  region: Region,
  maxArrivalsPerClass?: number,
): { classIndex: number; timesMs: number[] }[] {
  const streams = new RandomStreams(input.seed);
  const { workload } = input;
  const totalWeight = workload.classMix.reduce((sum, share) => sum + share.weight, 0);
  const regionClassIds = region.input.requestClasses.map((requestClass) => requestClass.id);

  return region.splits.flatMap((split) => {
    const requestClass = input.requestClasses[split.classIndex];
    const share = workload.classMix.find((entry) => entry.requestClassId === requestClass?.id);
    if (requestClass === undefined || share === undefined || split.firstDiscreteStep === null) {
      return [];
    }
    // The region has only the classes that reach it, in the same order as the input.
    const regionIndex = regionClassIds.indexOf(requestClass.id);
    if (regionIndex < 0) {
      return [];
    }
    const timesMs = generateArrivalTimes({
      profile: scaleProfile(
        workload.profile,
        (share.weight / totalWeight) * split.entryProbability,
      ),
      durationMs: workload.durationMs,
      model: workload.arrivalModel,
      stream: streams.stream(`boundary:${requestClass.id}`),
      ...(maxArrivalsPerClass === undefined ? {} : { maxArrivals: maxArrivalsPerClass }),
    });
    return [{ classIndex: regionIndex, timesMs }];
  });
}
