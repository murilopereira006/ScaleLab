import {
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

/**
 * Simulates the architecture event by event. It is a function of the input and the options:
 * the same seed always gives the same result.
 *
 * @throws ValidationError when the input refers to things that do not exist.
 * @throws ExecutionError when the run exceeds its limits.
 */
export function runDiscreteEventSimulation(
  input: SimulationInput,
  options: SimulationOptions = {},
): DiscreteEventResult {
  const failureIssues = validateFailures(input, options);
  if (failureIssues.length > 0) {
    throw new ValidationError("The failures are inconsistent with the architecture", failureIssues);
  }
  if (options.serviceTime !== undefined) {
    assertValidServiceTimeDistribution(options.serviceTime);
  }
  return new Simulation(buildSimulationModel(input), options).run();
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
