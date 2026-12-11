import type { SimulationInput } from "./simulation-input";
import type { EngineResult } from "./simulation-result";

/** Identifies the engine and the version of every model it used, recorded with each run. */
export interface EngineInfo {
  readonly name: string;
  /** Version of the engine as a whole, bumped when any result could change. */
  readonly version: string;
  /** Version of each mathematical model, so results can be tied to the formulas that made them. */
  readonly modelVersions: Readonly<Record<string, string>>;
}

/**
 * Contract every simulation engine honors. Engines are pure functions of their input: the same
 * input always gives the same result, and they never touch the interface or the network.
 */
export interface SimulationEngine<TResult extends EngineResult = EngineResult> {
  readonly info: EngineInfo;
  /** @throws ValidationError when the input is invalid; ExecutionError when the run fails. */
  run(input: SimulationInput): TResult;
}
