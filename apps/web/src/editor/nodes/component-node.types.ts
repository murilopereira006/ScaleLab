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

/** The state of a node in the step of a run the canvas is showing. */
export interface NodeLive {
  readonly utilization: number;
  readonly status: UtilizationStatus;
  /** Calls waiting at the end of the step. */
  readonly queued: number;
  /** Requests the node turned away in the step: the damage it took. */
  readonly rejected: number;
  /** Index of the step shown, so that each step's damage can be told from the last. */
  readonly step: number;
  readonly isDown: boolean;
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
  /** The node's state in the run being shown; it takes the place of the estimate. */
  readonly live?: NodeLive;
}

export type ComponentFlowNode = Node<ComponentNodeData, "component">;
