import { Background, Controls, ReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2;

export function ArchitectureCanvas() {
  return (
    <div className="grow" data-testid="architecture-canvas">
      <ReactFlow nodes={[]} edges={[]} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM} fitView>
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  );
}
