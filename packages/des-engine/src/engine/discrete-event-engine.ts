import {
  InterventionLog,
  MAX_RETRIES_PER_EDGE,
  validateInterventions,
  ValidationError,
  type SimulationEngine,
  type SimulationInput,
  type ValidationIssue,
} from "@scalelab/simulation-core";
import { buildSimulationModel } from "../model/simulation-model";
import { assertValidServiceTimeDistribution } from "../service/service-time";
import type { DiscreteEventResult } from "./discrete-event-result";
import { DES_ENGINE_INFO } from "./engine-info";
import { Simulation, type SimulationOptions } from "./simulation";

/** Weights must be positive numbers and belong to a load balancer that exists. */
function validateWeights(input: SimulationInput, options: SimulationOptions): ValidationIssue[] {
  const balancerIds = new Set(
    input.nodes.filter((node) => node.kind === "load-balancer").map((node) => node.id),
  );
  return Object.entries(options.replicaWeights ?? {}).flatMap(([balancerId, weights]) => {
    const path = ["replicaWeights", balancerId];
    if (!balancerIds.has(balancerId)) {
      return [
        {
          code: "UNKNOWN_WEIGHTS_BALANCER",
          message: `Weights refer to "${balancerId}", which is not a load balancer.`,
          path,
          params: { node: balancerId },
        },
      ];
    }
    return weights.every((weight) => Number.isFinite(weight) && weight > 0)
      ? []
      : [
          {
            code: "INVALID_REPLICA_WEIGHT",
            message: `The weights of "${balancerId}" must all be positive numbers.`,
            path,
            params: { node: balancerId },
          },
        ];
  });
}

function validateFailures(input: SimulationInput, options: SimulationOptions): ValidationIssue[] {
  const nodeIds = new Set(input.nodes.map((node) => node.id));
  return (options.failures ?? []).flatMap((failure, index): ValidationIssue[] => {
    const path = ["failures", index];
    if (!nodeIds.has(failure.nodeId)) {
      return [
        {
          code: "UNKNOWN_FAILURE_NODE",
          message: `A failure refers to the unknown node "${failure.nodeId}".`,
          path,
          params: { node: failure.nodeId },
        },
      ];
    }
    const validTimes =
      Number.isFinite(failure.atMs) &&
      failure.atMs >= 0 &&
      (failure.durationMs === null ||
        (Number.isFinite(failure.durationMs) && failure.durationMs > 0));
    return validTimes
      ? []
      : [
          {
            code: "INVALID_FAILURE_TIME",
            message: `The failure of "${failure.nodeId}" needs a start that is not negative and a duration that is positive.`,
            path,
            params: { node: failure.nodeId },
          },
        ];
  });
}

/** Retries are bounded: an edge that asks for more than the limit is a mistake, not a policy. */
function validateRetryLimits(input: SimulationInput): ValidationIssue[] {
  return input.edges.flatMap((edge, index): ValidationIssue[] =>
    edge.connection.maxRetries > MAX_RETRIES_PER_EDGE
      ? [
          {
            code: "RETRIES_UNBOUNDED",
            message: `Edge "${edge.id}" retries ${String(edge.connection.maxRetries)} times, more than the limit of ${String(MAX_RETRIES_PER_EDGE)}.`,
            path: ["edges", index, "connection", "maxRetries"],
            params: { edge: edge.id, limit: MAX_RETRIES_PER_EDGE },
          },
        ]
      : [],
  );
}

/**
 * A run that can be advanced a piece at a time, looked at and carried on: the same engine as
 * `runDiscreteEventSimulation`, which is this session run to the end.
 *
 * @throws ValidationError when the input or the options refer to things that do not exist.
 */
export function createDiscreteEventSession(
  input: SimulationInput,
  options: SimulationOptions = {},
): Simulation {
  checkRun(input, options);
  return new Simulation(buildSimulationModel(input), options);
}

function checkRun(input: SimulationInput, options: SimulationOptions): void {
  const log = options.interventions ?? InterventionLog.empty;
  const issues = [
    ...validateInterventions(input, log),
    ...log.entries.flatMap((entry, index): ValidationIssue[] =>
      entry.action.kind === "scale-node-replicas" || entry.action.kind === "add-cache"
        ? [
            {
              code: "SCALING_NEEDS_A_NEW_RUN",
              message: `The intervention "${entry.id}" changes the architecture of the run (it scales a node or adds a cache).`,
              path: ["interventions", index],
              params: { id: entry.id },
            },
          ]
        : [],
    ),
    ...validateRetryLimits(input),
    ...validateFailures(input, options),
    ...validateWeights(input, options),
  ];
  if (issues.length > 0) {
    throw new ValidationError("The failures are inconsistent with the architecture", issues);
  }
  if (options.serviceTime !== undefined) {
    assertValidServiceTimeDistribution(options.serviceTime);
  }
}

/**
 * Simulates the architecture event by event. It is a function of the input and the options:
 * the same seed always gives the same result.
 *
 * @throws ValidationError when the input refers to things that do not exist.
 * @throws ExecutionError when the run exceeds its limits (events, requests in progress, arrivals).
 */
export function runDiscreteEventSimulation(
  input: SimulationInput,
  options: SimulationOptions = {},
): DiscreteEventResult {
  return createDiscreteEventSession(input, options).run();
}

/** The discrete-event engine behind the common engine contract. */
export function createDiscreteEventEngine(
  options: SimulationOptions = {},
): SimulationEngine<DiscreteEventResult> {
  return {
    info: DES_ENGINE_INFO,
    run: (input) => runDiscreteEventSimulation(input, options),
  };
}
