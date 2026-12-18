import type { ComponentCategory } from "@scalelab/application";
import type { Port } from "@scalelab/domain";
import type { ResourceKind, UtilizationStatus } from "@scalelab/simulation-core";
import type { Node } from "@xyflow/react";

/** The most loaded resource of a node according to the analytical preview. */
export interface NodeEstimate {
  readonly resource: ResourceKind;
  readonly utilization: number;
  readonly status: UtilizationStatus;
}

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
  /** Result of the analytical preview for this node, when there is one. */
  readonly estimate?: NodeEstimate;
  /** Taken down during a simulation run. */
  readonly isDown?: boolean;
}

export type ComponentFlowNode = Node<ComponentNodeData, "component">;
