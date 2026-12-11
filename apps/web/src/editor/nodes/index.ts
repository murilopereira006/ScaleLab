export { ComponentFlowNode } from "./ComponentFlowNode";
export type {
  ComponentFlowNode as ComponentFlowNodeType,
  ComponentNodeData,
} from "./component-node.types";
export { HostFlowNode } from "./HostFlowNode";
export type { HostFlowNode as HostFlowNodeType, HostNodeData } from "./host-node.types";

import type { ComponentFlowNode as ComponentFlowNodeType } from "./component-node.types";
import type { HostFlowNode as HostFlowNodeType } from "./host-node.types";

/** Every kind of node the canvas can draw. */
export type ArchitectureFlowNode = ComponentFlowNodeType | HostFlowNodeType;
