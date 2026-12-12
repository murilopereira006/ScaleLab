import type { z } from "zod";
import type { ComponentTypeId, Port } from "@scalelab/domain";

export const COMPONENT_CATEGORIES = [
  "traffic",
  "compute",
  "networking",
  "storage",
  "messaging",
  "infrastructure",
] as const;
export type ComponentCategory = (typeof COMPONENT_CATEGORIES)[number];

/**
 * The models that simulate a component in each engine, by the names the engines record in
 * `engine.modelVersions` of their results, and the document that explains them.
 */
export interface SimulationModelBinding {
  /** Models of the analytical engine that give the component its behavior. */
  readonly analytical: readonly string[];
  /** Models of the discrete-event engine that give the component its behavior. */
  readonly discreteEvent: readonly string[];
  /** Where the models are documented, relative to `docs/mathematical-models`. */
  readonly documentation: string;
}

/**
 * The cost models that price a component, by name (the names of the cost estimator), or `none`
 * for a component that costs nothing of its own.
 */
export interface CostModelBinding {
  /** Cost models of the cost estimator that apply to the component. */
  readonly models: readonly string[];
  /** Why the component is priced the way it is, in a line. */
  readonly note: string;
}

/**
 * Everything the editor and the engines need to know about a kind of component.
 * Definitions are data: adding a component never requires changing the registry.
 */
export interface NodeDefinition<TConfig extends Record<string, unknown>> {
  readonly type: ComponentTypeId;
  readonly displayName: string;
  readonly description: string;
  readonly category: ComponentCategory;
  readonly ports: readonly Port[];
  /** Validates the `config` of nodes of this type. */
  readonly configSchema: z.ZodType<TConfig>;
  /** Settings a freshly created node starts with. Must satisfy `configSchema`. */
  readonly defaultConfig: TConfig;
  /**
   * Whether a simulation model is bound to this component. Components without one can be
   * placed on the canvas but are flagged as not simulatable. It is true exactly when
   * `simulationModel` is set.
   */
  readonly isSimulatable: boolean;
  /** The models that simulate the component. Required for it to be simulatable. */
  readonly simulationModel?: SimulationModelBinding;
  /** The cost models that price the component. */
  readonly costModel?: CostModelBinding;
}

export type AnyNodeDefinition = NodeDefinition<Record<string, unknown>>;
