import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type FinalConnectionState,
  type OnNodesChange,
  type NodeTypes,
  type OnEdgesChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useRef, type DragEvent, type ReactNode } from "react";
import { ComponentFlowNode, HostFlowNode, type ArchitectureFlowNode } from "../nodes";
import { useI18n } from "../../i18n";
import { usePrefersReducedMotion } from "../../motion";
import { COMPONENT_DRAG_MEDIA_TYPE } from "../palette/palette-drag";

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2;
/** Nodes snap to this grid, in canvas units, so diagrams stay aligned. */
const SNAP_GRID_SIZE = 16;
/** The graph paper marks every third module of the grid with a small ×. */
const GRID_MARK_EVERY = 3;
const GRID_MARK_SIZE = 5;

/** Declared outside the component so React Flow does not re-register the types on each render. */
const NODE_TYPES: NodeTypes = { component: ComponentFlowNode, host: HostFlowNode };

/** What both `Connection` and `Edge` expose about the ports being joined. */
export interface ConnectionLike {
  readonly source: string;
  readonly sourceHandle?: string | null | undefined;
  readonly target: string;
  readonly targetHandle?: string | null | undefined;
}

interface Position {
  readonly x: number;
  readonly y: number;
}

interface ArchitectureCanvasProps {
  readonly nodes: readonly ArchitectureFlowNode[];
  readonly edges: readonly Edge[];
  readonly onNodesChange: OnNodesChange<ArchitectureFlowNode>;
  readonly onEdgesChange: OnEdgesChange;
  readonly onNodesDragStop: (positions: Readonly<Record<string, Position>>) => void;
  readonly onComponentDropped: (componentType: string, position: Position) => void;
  readonly isValidConnection: (connection: ConnectionLike) => boolean;
  readonly onConnect: (connection: Connection) => void;
  readonly onConnectionRejected: (connection: Connection) => void;
  readonly overlay?: ReactNode;
  /** When this number changes the canvas fits the whole diagram in view. */
  readonly fitViewRequestId: number;
  /** Nothing can be moved, connected or dropped: the canvas only shows the architecture. */
  readonly isLocked?: boolean;
}

/** A drop on a handle that React Flow refused, normalized so that `source` is always the output. */
function readRejectedConnection(state: FinalConnectionState): Connection | null {
  const { fromHandle, toHandle, isValid } = state;
  if (isValid !== false || toHandle === null) {
    return null;
  }
  const isReversed = fromHandle.type === "target";
  const [from, to] = isReversed ? [toHandle, fromHandle] : [fromHandle, toHandle];
  return {
    source: from.nodeId,
    sourceHandle: from.id ?? null,
    target: to.nodeId,
    targetHandle: to.id ?? null,
  };
}

/** From this many components on, only those in view are drawn: a large diagram stays smooth. */
const VISIBLE_ONLY_FROM = 100;

function CanvasContent({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onNodesDragStop,
  onComponentDropped,
  isValidConnection,
  onConnect,
  onConnectionRejected,
  overlay,
  fitViewRequestId,
  isLocked = false,
}: ArchitectureCanvasProps) {
  const { t } = useI18n();
  const { screenToFlowPosition, fitView } = useReactFlow();
  const reducedMotion = usePrefersReducedMotion();
  const ariaLabelConfig = useMemo(
    () => ({
      "node.a11yDescription.default": t("canvas.aria.nodeDescription"),
      "node.a11yDescription.keyboardDisabled": t("canvas.aria.nodeDescriptionKeyboardDisabled"),
      "edge.a11yDescription.default": t("canvas.aria.edgeDescription"),
      "controls.ariaLabel": t("canvas.aria.controls"),
      "controls.zoomIn.ariaLabel": t("canvas.aria.zoomIn"),
      "controls.zoomOut.ariaLabel": t("canvas.aria.zoomOut"),
      "controls.fitView.ariaLabel": t("canvas.aria.fitView"),
      "controls.interactive.ariaLabel": t("canvas.aria.interactive"),
      "minimap.ariaLabel": t("canvas.aria.minimap"),
      "handle.ariaLabel": t("canvas.aria.handle"),
    }),
    [t],
  );
  // React Flow wants arrays it may own; they change only when the nodes or the edges do.
  const flowNodes = useMemo(() => [...nodes], [nodes]);
  const flowEdges = useMemo(() => [...edges], [edges]);
  const handledFitRequestId = useRef(fitViewRequestId);

  useEffect(() => {
    if (handledFitRequestId.current !== fitViewRequestId) {
      handledFitRequestId.current = fitViewRequestId;
      void fitView({ duration: reducedMotion ? 0 : 200 });
    }
  }, [fitViewRequestId, fitView, reducedMotion]);

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!isLocked && event.dataTransfer.types.includes(COMPONENT_DRAG_MEDIA_TYPE)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    const componentType = event.dataTransfer.getData(COMPONENT_DRAG_MEDIA_TYPE);
    if (isLocked || componentType === "") {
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
        nodes={flowNodes}
        edges={flowEdges}
        onlyRenderVisibleElements={nodes.length > VISIBLE_ONLY_FROM}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={(_event, _node, draggedNodes) => {
          onNodesDragStop(
            Object.fromEntries(
              draggedNodes.map((node) => [node.id, { x: node.position.x, y: node.position.y }]),
            ),
          );
        }}
        isValidConnection={isValidConnection}
        onConnect={onConnect}
        onConnectEnd={(_event, connectionState) => {
          const rejected = readRejectedConnection(connectionState);
          if (rejected !== null) {
            onConnectionRejected(rejected);
          }
        }}
        ariaLabelConfig={ariaLabelConfig}
        deleteKeyCode={null}
        nodesDraggable={!isLocked}
        nodesConnectable={!isLocked}
        elementsSelectable={!isLocked}
        snapToGrid
        snapGrid={[SNAP_GRID_SIZE, SNAP_GRID_SIZE]}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        fitView
      >
        <Background id="grid-dots" gap={SNAP_GRID_SIZE} size={1} />
        <Background
          id="grid-marks"
          variant={BackgroundVariant.Cross}
          gap={SNAP_GRID_SIZE * GRID_MARK_EVERY}
          size={GRID_MARK_SIZE}
        />
        <Controls />
        <MiniMap pannable zoomable ariaLabel={t("canvas.minimap")} />
      </ReactFlow>
      {overlay}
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
