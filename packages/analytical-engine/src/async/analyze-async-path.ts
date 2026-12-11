import {
  boundedCapacity,
  classifyUtilization,
  type ResourceUsage,
  type UtilizationStatus,
} from "@scalelab/simulation-core";
import { createResourceUsage } from "../capacity";
import { analyzeMMcK } from "../queueing";

const MILLISECONDS_PER_SECOND = 1000;

/** The part of the queue and of the worker that the asynchronous model needs. */
export interface AsyncPathParameters {
  /** Messages the queue can hold while they wait. */
  readonly maxMessages: number;
  /** How long a message is kept before it expires, in milliseconds. */
  readonly retentionMs: number;
  /** Messages published per second, which is also the rate at which jobs are created. */
  readonly publishRatePerSecond: number;
  /**
   * Jobs the workers can run at once. Null when no worker consumes the queue, so nothing is
   * ever taken from it.
   */
  readonly workerSlots: number | null;
  /** How long a job keeps its slot, in milliseconds: its own work plus what it waits for. */
  readonly jobHoldTimeMs: number;
  /** CPU the workers have, in cores, and the CPU time of one job. Used as a second limit. */
  readonly workerCores: number;
  readonly jobCpuTimeMs: number;
}

export interface AsyncPathAnalysis {
  readonly publishRatePerSecond: number;
  /** Jobs per second the workers can complete, the lower of their CPU and slot limits. */
  readonly consumerCapacityPerSecond: number;
  /** Publish rate over consumer capacity. At or above 1 the backlog grows without bound. */
  readonly utilization: number;
  readonly status: UtilizationStatus;
  /** The queue as a resource: mean messages waiting against the messages it can hold. */
  readonly queue: ResourceUsage;
  /** Probability that a published message is turned away because the queue is full. */
  readonly rejectionProbability: number;
  /** Mean time a message waits before a worker takes it, in milliseconds. */
  readonly meanMessageAgeMs: number;
  /** Mean time from publication to the end of the job, in milliseconds. */
  readonly jobLatencyMs: number;
  /**
   * Seconds until a queue that starts empty is full, when the workers cannot keep up. Null when
   * the workers keep up.
   */
  readonly secondsUntilFull: number | null;
  /** True when messages wait longer than the queue keeps them, so some expire unprocessed. */
  readonly exceedsRetention: boolean;
}

/**
 * Asynchronous path of a request: the request ends when it publishes to the queue, and a job
 * with its own path and metrics runs when a worker takes the message.
 *
 * The workers are an M/M/c/K system: c is the number of jobs they can run at once, the service
 * time is the job's hold time, and K adds the queue's capacity. When the offered rate exceeds
 * what the workers can complete, the backlog grows at the difference and the model reports how
 * long the queue takes to fill, and how old messages are once it is full.
 */
export function analyzeAsyncPath(parameters: AsyncPathParameters): AsyncPathAnalysis {
  const {
    publishRatePerSecond,
    workerSlots,
    jobHoldTimeMs,
    workerCores,
    jobCpuTimeMs,
    maxMessages,
    retentionMs,
  } = parameters;

  const slotLimit =
    workerSlots === null || jobHoldTimeMs <= 0
      ? workerSlots === null
        ? 0
        : Number.POSITIVE_INFINITY
      : (workerSlots * MILLISECONDS_PER_SECOND) / jobHoldTimeMs;
  const cpuLimit =
    workerSlots === null
      ? 0
      : jobCpuTimeMs <= 0
        ? Number.POSITIVE_INFINITY
        : (workerCores * MILLISECONDS_PER_SECOND) / jobCpuTimeMs;
  const consumerCapacityPerSecond = Math.min(slotLimit, cpuLimit);
  const utilization =
    publishRatePerSecond === 0 ? 0 : publishRatePerSecond / consumerCapacityPerSecond;
  const keepsUp = utilization < 1;
  const status = classifyUtilization(utilization);

  if (
    workerSlots !== null &&
    consumerCapacityPerSecond > 0 &&
    Number.isFinite(consumerCapacityPerSecond) &&
    jobHoldTimeMs > 0
  ) {
    // The slots are the servers. Another limit (CPU) can make jobs take longer than their hold
    // time suggests, which the effective service time below accounts for.
    const effectiveServiceMs = (workerSlots * MILLISECONDS_PER_SECOND) / consumerCapacityPerSecond;
    const model = analyzeMMcK(
      publishRatePerSecond,
      MILLISECONDS_PER_SECOND / effectiveServiceMs,
      workerSlots,
      workerSlots + maxMessages,
    );
    const meanMessageAgeMs = model.meanWaitSeconds * MILLISECONDS_PER_SECOND;
    return {
      publishRatePerSecond,
      consumerCapacityPerSecond,
      utilization,
      status,
      queue: createResourceUsage(
        "queue",
        model.meanQueueLength,
        boundedCapacity(maxMessages),
        "messages",
      ),
      rejectionProbability: model.blockingProbability,
      meanMessageAgeMs,
      jobLatencyMs: meanMessageAgeMs + effectiveServiceMs,
      secondsUntilFull: keepsUp
        ? null
        : maxMessages / (publishRatePerSecond - consumerCapacityPerSecond),
      exceedsRetention: meanMessageAgeMs > retentionMs,
    };
  }

  // The workers take nothing from the queue (none is connected, or their jobs never finish), or
  // jobs take no time at all, in which case nothing waits.
  const hasNoConsumer = consumerCapacityPerSecond === 0;
  return {
    publishRatePerSecond,
    consumerCapacityPerSecond,
    utilization: hasNoConsumer && publishRatePerSecond > 0 ? Number.POSITIVE_INFINITY : 0,
    status: hasNoConsumer && publishRatePerSecond > 0 ? "saturated" : "idle",
    queue: createResourceUsage(
      "queue",
      hasNoConsumer ? publishRatePerSecond * (retentionMs / MILLISECONDS_PER_SECOND) : 0,
      boundedCapacity(maxMessages),
      "messages",
    ),
    rejectionProbability: 0,
    meanMessageAgeMs: hasNoConsumer && publishRatePerSecond > 0 ? Number.POSITIVE_INFINITY : 0,
    jobLatencyMs: hasNoConsumer && publishRatePerSecond > 0 ? Number.POSITIVE_INFINITY : 0,
    secondsUntilFull:
      hasNoConsumer && publishRatePerSecond > 0 ? maxMessages / publishRatePerSecond : null,
    exceedsRetention: hasNoConsumer && publishRatePerSecond > 0,
  };
}
