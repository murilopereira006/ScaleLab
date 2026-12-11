import type { NodeProps } from "@xyflow/react";
import { ComponentNode } from "./ComponentNode";
import type { ComponentFlowNode as ComponentFlowNodeType } from "./component-node.types";

/** Container: adapts React Flow's node props to the presentational component. */
export function ComponentFlowNode({ data, selected }: NodeProps<ComponentFlowNodeType>) {
  return <ComponentNode data={data} isSelected={selected} />;
}
