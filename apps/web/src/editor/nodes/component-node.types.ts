import type { ComponentCategory } from "@scalelab/application";
import type { Port } from "@scalelab/domain";
import type { Node } from "@xyflow/react";

/** Everything the presentational node needs, already resolved from the registry. */
export interface ComponentNodeData extends Record<string, unknown> {
  readonly name: string;
  /** Component type id, used to look up translated names. */
  readonly componentType: string;
  /** English name from the catalog, shown when no translation exists. */
  readonly typeLabel: string;
  readonly category: ComponentCategory;
  readonly isSimulatable: boolean;
  readonly ports: readonly Port[];
}

export type ComponentFlowNode = Node<ComponentNodeData, "component">;
