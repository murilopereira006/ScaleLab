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
   * placed on the canvas but are flagged as not simulatable.
   */
  readonly isSimulatable: boolean;
}

export type AnyNodeDefinition = NodeDefinition<Record<string, unknown>>;
