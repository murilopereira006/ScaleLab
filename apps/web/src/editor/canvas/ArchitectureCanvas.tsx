import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type OnNodesChange,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { DragEvent } from "react";
import { ComponentFlowNode } from "../nodes";
import type { ComponentFlowNodeType } from "../nodes";
import { COMPONENT_DRAG_MEDIA_TYPE } from "../palette/palette-drag";

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2;

/** Declared outside the component so React Flow does not re-register the types on each render. */
const NODE_TYPES: NodeTypes = { component: ComponentFlowNode };

interface Position {
  readonly x: number;
  readonly y: number;
}

interface ArchitectureCanvasProps {
  readonly nodes: readonly ComponentFlowNodeType[];
  readonly edges: readonly Edge[];
  readonly onNodesChange: OnNodesChange<ComponentFlowNodeType>;
  readonly onNodesDragStop: (positions: Readonly<Record<string, Position>>) => void;
  readonly onComponentDropped: (componentType: string, position: Position) => void;
}

function CanvasContent({
  nodes,
  edges,
  onNodesChange,
  onNodesDragStop,
  onComponentDropped,
}: ArchitectureCanvasProps) {
  const { screenToFlowPosition } = useReactFlow();

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (event.dataTransfer.types.includes(COMPONENT_DRAG_MEDIA_TYPE)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    const componentType = event.dataTransfer.getData(COMPONENT_DRAG_MEDIA_TYPE);
    if (componentType === "") {
      return;
    }
    event.preventDefault();
    onComponentDropped(componentType, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  }

  return (
    <div
      className="grow"
      data-testid="architecture-canvas"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={[...nodes]}
        edges={[...edges]}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onNodeDragStop={(_event, _node, draggedNodes) => {
          onNodesDragStop(
            Object.fromEntries(
              draggedNodes.map((node) => [node.id, { x: node.position.x, y: node.position.y }]),
            ),
          );
        }}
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

export function ArchitectureCanvas(props: ArchitectureCanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasContent {...props} />
    </ReactFlowProvider>
  );
}
