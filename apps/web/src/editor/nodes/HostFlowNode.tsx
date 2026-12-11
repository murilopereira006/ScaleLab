import type { NodeProps } from "@xyflow/react";
import type { HostFlowNode as HostFlowNodeType } from "./host-node.types";
import { HostNode } from "./HostNode";

export function HostFlowNode({ data, selected }: NodeProps<HostFlowNodeType>) {
  return <HostNode data={data} isSelected={selected} />;
}
