import type { SimulationEngine, SimulationInput } from "@scalelab/simulation-core";
import { buildSimulationModel } from "../model/simulation-model";
import { assertValidServiceTimeDistribution } from "../service/service-time";
import type { DiscreteEventResult } from "./discrete-event-result";
import { DES_ENGINE_INFO } from "./engine-info";
import { Simulation, type SimulationOptions } from "./simulation";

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
