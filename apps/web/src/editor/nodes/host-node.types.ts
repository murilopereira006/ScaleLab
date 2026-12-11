import type { Node } from "@xyflow/react";

export interface HostNodeData extends Record<string, unknown> {
  readonly name: string;
  readonly componentType: string;
  readonly typeLabel: string;
  readonly nestedCount: number;
}

export type HostFlowNode = Node<HostNodeData, "host">;
