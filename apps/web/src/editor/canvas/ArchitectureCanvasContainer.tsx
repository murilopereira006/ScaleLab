import { createAddNodeCommand, createMoveNodesCommand } from "@scalelab/application";
import type { OnNodesChange } from "@xyflow/react";
import { useCallback, useMemo, useState } from "react";
import { componentRegistry } from "../component-registry";
import type { ComponentFlowNodeType } from "../nodes";
import {
  selectArchitecture,
  selectExecute,
  selectNodePositions,
  useDocumentStore,
} from "../state/document-store";
import { selectSelectedNodeIds, useUiStore } from "../state/ui-store";
import { ArchitectureCanvas } from "./ArchitectureCanvas";
import { mapArchitectureToFlowEdges, mapArchitectureToFlowNodes } from "./map-draft-to-flow";

interface Position {
  readonly x: number;
  readonly y: number;
}

interface Measurement {
  readonly width: number;
  readonly height: number;
}

export function ArchitectureCanvasContainer() {
  const architecture = useDocumentStore(selectArchitecture);
  const nodePositions = useDocumentStore(selectNodePositions);
  const execute = useDocumentStore(selectExecute);
  const selectedNodeIds = useUiStore(selectSelectedNodeIds);
  const selectNodes = useUiStore((state) => state.selectNodes);
  // Measurements reported by React Flow and positions of nodes being dragged right now.
  // Interface state: a drag is committed to the document only when it ends.
  const [measurements, setMeasurements] = useState<Readonly<Record<string, Measurement>>>({});
  const [draggingPositions, setDraggingPositions] = useState<Readonly<Record<string, Position>>>(
    {},
  );

  const nodes = useMemo(
    () =>
      mapArchitectureToFlowNodes(
        architecture,
        { ...nodePositions, ...draggingPositions },
        componentRegistry,
      ).map((node) => ({
        ...node,
        selected: selectedNodeIds.includes(node.id),
        dragging: node.id in draggingPositions,
        ...(measurements[node.id] === undefined ? {} : { measured: measurements[node.id] }),
      })),
    [architecture, nodePositions, draggingPositions, selectedNodeIds, measurements],
  );
  const edges = useMemo(() => mapArchitectureToFlowEdges(architecture), [architecture]);

  const handleNodesChange: OnNodesChange<ComponentFlowNodeType> = useCallback(
    (changes) => {
      const movedPositions: Record<string, Position> = {};
      const measured: Record<string, Measurement> = {};
      let nextSelection: string[] | null = null;

      for (const change of changes) {
        if (change.type === "position" && change.position !== undefined) {
          movedPositions[change.id] = change.position;
        }
        if (change.type === "dimensions" && change.dimensions !== undefined) {
          measured[change.id] = change.dimensions;
        }
        if (change.type === "select") {
          const current: readonly string[] = nextSelection ?? useUiStore.getState().selectedNodeIds;
          nextSelection = change.selected
            ? [...current.filter((id) => id !== change.id), change.id]
            : current.filter((id) => id !== change.id);
        }
      }
      if (Object.keys(movedPositions).length > 0) {
        setDraggingPositions((previous) => ({ ...previous, ...movedPositions }));
      }
      if (Object.keys(measured).length > 0) {
        setMeasurements((previous) => ({ ...previous, ...measured }));
      }
      if (nextSelection !== null) {
        selectNodes(nextSelection);
      }
    },
    [selectNodes],
  );

  return (
    <ArchitectureCanvas
      nodes={nodes}
      edges={edges}
      onNodesChange={handleNodesChange}
      onNodesDragStop={(positions) => {
        execute(createMoveNodesCommand(positions));
        setDraggingPositions({});
      }}
      onComponentDropped={(componentType, position) => {
        const definition = componentRegistry
          .list()
          .find((candidate) => candidate.type === componentType);
        if (definition !== undefined) {
          execute(createAddNodeCommand({ definition, position }));
        }
      }}
    />
  );
}
