import { ExecutionError } from "@scalelab/simulation-core";
import { calculateErlangC } from "./erlang";

/** Largest number of states (servers plus waiting room) the finite queue model evaluates. */
export const MAX_QUEUE_STATES = 2_000_000;

/** Steady state of a queue. Times are in seconds, rates in events per second. */
export interface QueueMetrics {
  readonly arrivalRate: number;
  readonly serviceRate: number;
  readonly servers: number;
  /** Total places (in service plus waiting) for a finite queue, or null for unlimited waiting room. */
  readonly capacity: number | null;
  /** Offered load in erlangs: arrival rate over the service rate of one server. */
  readonly offeredLoad: number;
  /** Fraction of the servers' time spent serving, counting only the requests that are accepted. */
  readonly utilization: number;
  /** False when an unlimited queue receives more work than the servers can do. */
  readonly isStable: boolean;
  /** Probability that an arrival is turned away because the queue is full. */
  readonly blockingProbability: number;
  /** Probability that an accepted arrival has to wait. */
  readonly waitingProbability: number;
  /** Requests per second that are accepted and served. */
  readonly throughput: number;
  readonly meanQueueLength: number;
  readonly meanSystemLength: number;
  readonly meanWaitSeconds: number;
  readonly meanResponseSeconds: number;
}

function assertRates(arrivalRate: number, serviceRate: number, servers: number): void {
  if (!(arrivalRate >= 0) || !Number.isFinite(arrivalRate)) {
    throw new RangeError(
      `arrivalRate must be a non-negative, finite number, received ${arrivalRate}`,
    );
  }
  if (!(serviceRate > 0) || !Number.isFinite(serviceRate)) {
    throw new RangeError(`serviceRate must be a positive, finite number, received ${serviceRate}`);
  }
  if (!Number.isInteger(servers) || servers < 1) {
    throw new RangeError(`servers must be a positive integer, received ${servers}`);
  }
}

function createUnstableMetrics(
  arrivalRate: number,
  serviceRate: number,
  servers: number,
): QueueMetrics {
  return {
    arrivalRate,
    serviceRate,
    servers,
    capacity: null,
    offeredLoad: arrivalRate / serviceRate,
    utilization: 1,
    isStable: false,
    blockingProbability: 0,
    waitingProbability: 1,
    throughput: servers * serviceRate,
    meanQueueLength: Number.POSITIVE_INFINITY,
    meanSystemLength: Number.POSITIVE_INFINITY,
    meanWaitSeconds: Number.POSITIVE_INFINITY,
    meanResponseSeconds: Number.POSITIVE_INFINITY,
  };
}

/**
 * M/M/c: Poisson arrivals, exponential service, c servers, unlimited waiting room.
 * With c = 1 this is the M/M/1 queue.
 */
export function analyzeMMc(
  arrivalRate: number,
  serviceRate: number,
  servers: number,
): QueueMetrics {
  assertRates(arrivalRate, serviceRate, servers);
  const offeredLoad = arrivalRate / serviceRate;
  if (offeredLoad >= servers) {
    return createUnstableMetrics(arrivalRate, serviceRate, servers);
  }
  const waitingProbability = calculateErlangC(servers, offeredLoad);
  const utilization = offeredLoad / servers;
  const meanQueueLength = (waitingProbability * utilization) / (1 - utilization);
  const meanWaitSeconds = arrivalRate === 0 ? 0 : meanQueueLength / arrivalRate;
  return {
    arrivalRate,
    serviceRate,
    servers,
    capacity: null,
    offeredLoad,
    utilization,
    isStable: true,
    blockingProbability: 0,
    waitingProbability,
    throughput: arrivalRate,
    meanQueueLength,
    meanSystemLength: meanQueueLength + offeredLoad,
    meanWaitSeconds,
    meanResponseSeconds: meanWaitSeconds + 1 / serviceRate,
  };
}

/** M/M/1: a single server and unlimited waiting room. */
export function analyzeMM1(arrivalRate: number, serviceRate: number): QueueMetrics {
  return analyzeMMc(arrivalRate, serviceRate, 1);
}

/**
 * M/M/c/K: like M/M/c but at most `capacity` requests (in service plus waiting) are accepted;
 * the rest are rejected. Always stable. Computed from the steady-state probabilities in log
 * space, so very large server counts do not overflow.
 *
 * @throws ExecutionError when the model has more than MAX_QUEUE_STATES states.
 */
export function analyzeMMcK(
  arrivalRate: number,
  serviceRate: number,
  servers: number,
  capacity: number,
): QueueMetrics {
  assertRates(arrivalRate, serviceRate, servers);
  if (!Number.isInteger(capacity) || capacity < servers) {
    throw new RangeError(
      `capacity must be an integer of at least the number of servers, received ${capacity}`,
    );
  }
  if (capacity > MAX_QUEUE_STATES) {
    throw new ExecutionError(
      "QUEUE_MODEL_TOO_LARGE",
      `The queue model has ${capacity} states, more than the limit of ${MAX_QUEUE_STATES}`,
    );
  }
  const offeredLoad = arrivalRate / serviceRate;
  if (arrivalRate === 0) {
    return {
      arrivalRate,
      serviceRate,
      servers,
      capacity,
      offeredLoad: 0,
      utilization: 0,
      isStable: true,
      blockingProbability: 0,
      waitingProbability: 0,
      throughput: 0,
      meanQueueLength: 0,
      meanSystemLength: 0,
      meanWaitSeconds: 0,
      meanResponseSeconds: 1 / serviceRate,
    };
  }

  const logLoad = Math.log(offeredLoad);
  const logUtilizationPerServer = logLoad - Math.log(servers);
  const logTerms = new Array<number>(capacity + 1);
  let logFactorial = 0;
  logTerms[0] = 0;
  for (let state = 1; state <= capacity; state += 1) {
    if (state <= servers) {
      logFactorial += Math.log(state);
      logTerms[state] = state * logLoad - logFactorial;
    } else {
      logTerms[state] = (logTerms[servers] ?? 0) + (state - servers) * logUtilizationPerServer;
    }
  }
  const largest = logTerms.reduce(
    (maximum, value) => Math.max(maximum, value),
    Number.NEGATIVE_INFINITY,
  );
  let normalizer = 0;
  for (const logTerm of logTerms) {
    normalizer += Math.exp(logTerm - largest);
  }

  let meanSystemLength = 0;
  let meanQueueLength = 0;
  let probabilityAllBusy = 0;
  logTerms.forEach((logTerm, state) => {
    const probability = Math.exp(logTerm - largest) / normalizer;
    meanSystemLength += state * probability;
    if (state > servers) {
      meanQueueLength += (state - servers) * probability;
    }
    if (state >= servers) {
      probabilityAllBusy += probability;
    }
  });
  const blockingProbability = Math.exp((logTerms[capacity] ?? 0) - largest) / normalizer;
  const throughput = arrivalRate * (1 - blockingProbability);
  const acceptedWaiting =
    blockingProbability < 1
      ? (probabilityAllBusy - blockingProbability) / (1 - blockingProbability)
      : 0;
  const meanWaitSeconds = throughput === 0 ? 0 : meanQueueLength / throughput;
  return {
    arrivalRate,
    serviceRate,
    servers,
    capacity,
    offeredLoad,
    utilization: throughput / (servers * serviceRate),
    isStable: true,
    blockingProbability,
    waitingProbability: acceptedWaiting,
    throughput,
    meanQueueLength,
    meanSystemLength,
    meanWaitSeconds,
    meanResponseSeconds: meanWaitSeconds + 1 / serviceRate,
  };
}
