import type { ComponentCategory } from "@scalelab/application";
import type { Port } from "@scalelab/domain";
import type { Node } from "@xyflow/react";

/** Everything the presentational node needs, already resolved from the registry. */
export interface ComponentNodeData extends Record<string, unknown> {
  readonly name: string;
  readonly typeLabel: string;
  readonly category: ComponentCategory;
  readonly isSimulatable: boolean;
  readonly ports: readonly Port[];
}

export type ComponentFlowNode = Node<ComponentNodeData, "component">;
