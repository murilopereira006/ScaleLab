import { Background, Controls, ReactFlow, type Edge, type NodeTypes } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ComponentFlowNode } from "../nodes";
import type { ComponentFlowNodeType } from "../nodes";

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2;

/** Declared outside the component so React Flow does not re-register the types on each render. */
const NODE_TYPES: NodeTypes = { component: ComponentFlowNode };

interface ArchitectureCanvasProps {
  readonly nodes: readonly ComponentFlowNodeType[];
  readonly edges: readonly Edge[];
}

export function ArchitectureCanvas({ nodes, edges }: ArchitectureCanvasProps) {
  return (
    <div className="grow" data-testid="architecture-canvas">
      <ReactFlow
        nodes={[...nodes]}
        edges={[...edges]}
        nodeTypes={NODE_TYPES}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        fitView
      >
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  );
}
