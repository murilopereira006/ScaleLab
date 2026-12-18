import {
  checkConnection,
  composeCommands,
  createAddEdgeCommand,
  createAddNodeCommand,
  createMoveNodesCommand,
  createSetNodeHostCommand,
  type EditorCommand,
} from "@scalelab/application";
import type { Architecture, NodePosition } from "@scalelab/domain";
import type { OnEdgesChange, OnNodesChange } from "@xyflow/react";
import { useCallback, useMemo, useState } from "react";
import { translateConnectionRejection, useI18n } from "../../i18n";
import { readLatestResult, selectPreview, usePreviewStore } from "../preview/preview-store";
import { useSimulationStore } from "../../simulation";
import { componentRegistry } from "../component-registry";
import type { ArchitectureFlowNode } from "../nodes";
import {
  selectArchitecture,
  selectExecute,
  selectNodePositions,
  useDocumentStore,
} from "../state/document-store";
import {
  selectFitViewRequestId,
  selectNotice,
  selectSelectedEdgeId,
  selectSelectedNodeIds,
  useUiStore,
} from "../state/ui-store";
import { ArchitectureCanvas, type ConnectionLike } from "./ArchitectureCanvas";
import { CanvasNotice } from "./CanvasNotice";
import {
  ESTIMATED_NODE_SIZE,
  calculateCenter,
  calculateHostSize,
  findHostAtPoint,
  toAbsolutePosition,
  toRelativePosition,
  type HostBounds,
  type Point,
  type Size,
} from "./host-nesting";
import { buildOutages, nodesDownAt } from "../simulation/failures";
import { readLiveRun, type LiveRun } from "./live-run";
import { mapArchitectureToFlowEdges, mapArchitectureToFlowNodes } from "./map-draft-to-flow";
import { isSameFlowEdge, isSameFlowNode, useReusedList } from "./reuse-unchanged";

const HOST_CATEGORY = "infrastructure";

function listHostIds(architecture: Architecture): ReadonlySet<string> {
  return new Set(
    architecture.nodes
      .filter((node) => componentRegistry.get(node.componentType)?.category === HOST_CATEGORY)
      .map((node) => node.id),
  );
}

function listHostBounds(
  architecture: Architecture,
  positions: Readonly<Record<string, Point>>,
): HostBounds[] {
  const hostIds = listHostIds(architecture);
  return architecture.nodes
    .filter((node) => hostIds.has(node.id))
    .map((host) => {
      const hostPosition = positions[host.id] ?? { x: 0, y: 0 };
      const offsets = architecture.nodes
        .filter((node) => node.hostId === host.id)
        .map((node) => toRelativePosition(positions[node.id] ?? hostPosition, hostPosition));
      return { hostId: host.id, ...hostPosition, ...calculateHostSize(offsets) };
    });
}

/** Whether a component of this type takes load; one that only sends traffic does not. */
function carriesLoad(componentType: Architecture["nodes"][number]["componentType"]): boolean {
  return componentRegistry.get(componentType)?.category !== "traffic";
}

/** The node with its state in the run, when a run is being shown and the node is in it. */
function withLiveState(node: ArchitectureFlowNode, liveRun: LiveRun | null): ArchitectureFlowNode {
  if (liveRun === null || node.type !== "component") {
    return node;
  }
  const live = liveRun.nodes.get(node.id);
  return live === undefined ? node : { ...node, data: { ...node.data, live } };
}

interface ArchitectureCanvasContainerProps {
  /** The canvas only shows the architecture: used while simulating. */
  readonly isLocked?: boolean;
}

export function ArchitectureCanvasContainer({
  isLocked = false,
}: ArchitectureCanvasContainerProps) {
  const i18n = useI18n();
  const architecture = useDocumentStore(selectArchitecture);
  const nodePositions = useDocumentStore(selectNodePositions);
  const execute = useDocumentStore(selectExecute);
  const preview = usePreviewStore(selectPreview);
  const estimates = useMemo(() => {
    const result = readLatestResult(preview);
    const entries = (result?.nodes ?? []).flatMap((node) => {
      const worst = node.resources.find((usage) => usage.resource === node.worstResource);
      return worst === undefined || node.status === "idle"
        ? []
        : [
            [
              node.nodeId,
              { resource: worst.resource, utilization: worst.utilization, status: node.status },
            ] as const,
          ];
    });
    return new Map(entries);
  }, [preview]);
  const runStatus = useSimulationStore((state) => state.status);
  const latestFrame = useSimulationStore((state) => state.frames.at(-1));
  const interventions = useSimulationStore((state) => state.interventions);
  // The store's own list of down nodes is the one the run started with; what went down or came
  // back since is in the interventions the run accepted.
  const downNodeIds = useMemo(
    () => nodesDownAt(buildOutages(interventions), latestFrame?.endMs ?? 0),
    [interventions, latestFrame],
  );
  // While simulating, the canvas shows the run: from its first step until the next one starts.
  const liveRun = useMemo<LiveRun | null>(
    () =>
      isLocked && runStatus !== "idle" && latestFrame !== undefined
        ? readLiveRun(architecture, latestFrame, downNodeIds, carriesLoad)
        : null,
    [isLocked, runStatus, latestFrame, downNodeIds, architecture],
  );
  const isFlowing = runStatus === "running";
  const selectedNodeIds = useUiStore(selectSelectedNodeIds);
  const selectedEdgeId = useUiStore(selectSelectedEdgeId);
  const selectNodes = useUiStore((state) => state.selectNodes);
  const selectEdge = useUiStore((state) => state.selectEdge);
  const clearSelection = useUiStore((state) => state.clearSelection);
  const fitViewRequestId = useUiStore(selectFitViewRequestId);
  const notice = useUiStore(selectNotice);
  const showNotice = useUiStore((state) => state.showNotice);
  const dismissNotice = useUiStore((state) => state.dismissNotice);
  // Measurements reported by React Flow and positions of nodes being dragged right now.
  // Interface state: a drag is committed to the document only when it ends.
  const [measurements, setMeasurements] = useState<Readonly<Record<string, Size>>>({});
  const [draggingPositions, setDraggingPositions] = useState<Readonly<Record<string, Point>>>({});

  // The drawing of the architecture changes with the document; what a drag, a selection or a
  // measurement adds is applied on top, and the elements that did not change keep their identity.
  const drawn = useMemo(
    () => mapArchitectureToFlowNodes(architecture, nodePositions, componentRegistry, estimates),
    [architecture, nodePositions, estimates],
  );
  const decoratedNodes = useMemo(() => {
    const selectedIds = new Set(selectedNodeIds);
    return drawn.map((node): ArchitectureFlowNode => ({
      ...withLiveState(node, liveRun),
      position: draggingPositions[node.id] ?? node.position,
      selected: selectedIds.has(node.id),
      dragging: node.id in draggingPositions,
      ...(measurements[node.id] === undefined ? {} : { measured: measurements[node.id] }),
    }));
  }, [drawn, draggingPositions, selectedNodeIds, measurements, liveRun]);
  const nodes = useReusedList(decoratedNodes, isSameFlowNode);
  const decoratedEdges = useMemo(
    () =>
      mapArchitectureToFlowEdges(architecture).map((edge) => {
        const ratePerSecond = liveRun?.edgeRatesPerSecond[edge.id] ?? 0;
        return {
          ...edge,
          selected: edge.id === selectedEdgeId,
          ...(liveRun === null
            ? {}
            : {
                label: i18n.t("canvas.edgeRate", {
                  rate: i18n.formatNumber(ratePerSecond, { maximumFractionDigits: 0 }),
                }),
                className: isFlowing && ratePerSecond > 0 ? "is-flowing" : "is-live",
              }),
        };
      }),
    [architecture, selectedEdgeId, liveRun, isFlowing, i18n],
  );
  const edges = useReusedList(decoratedEdges, isSameFlowEdge);

  const handleNodesChange: OnNodesChange<ArchitectureFlowNode> = useCallback(
    (changes) => {
      const movedPositions: Record<string, Point> = {};
      const measured: Record<string, Size> = {};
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

  const handleEdgesChange: OnEdgesChange = useCallback(
    (changes) => {
      for (const change of changes) {
        if (change.type === "select") {
          if (change.selected) {
            selectEdge(change.id);
          } else if (useUiStore.getState().selectedEdgeId === change.id) {
            clearSelection();
          }
        }
      }
    },
    [selectEdge, clearSelection],
  );

  const evaluateConnection = useCallback((connection: ConnectionLike) => {
    const { architecture: current } = useDocumentStore.getState().draft;
    return checkConnection(current, componentRegistry, {
      sourceNodeId: connection.source,
      sourcePortId: connection.sourceHandle ?? "",
      targetNodeId: connection.target,
      targetPortId: connection.targetHandle ?? "",
    });
  }, []);

  /**
   * Turns the positions React Flow reports at the end of a drag (relative for nested nodes)
   * into absolute ones, and nests or un-nests nodes according to where they were dropped.
   */
  function commitDrag(flowPositions: Readonly<Record<string, Point>>) {
    const { architecture: current, layout } = useDocumentStore.getState().draft;
    const hostIds = listHostIds(current);
    const stored = layout.nodePositions;
    const absolute: Record<string, Point> = {};

    for (const [nodeId, position] of Object.entries(flowPositions)) {
      if (hostIds.has(nodeId)) {
        absolute[nodeId] = position;
      }
    }
    for (const [nodeId, position] of Object.entries(flowPositions)) {
      const node = current.nodes.find((candidate) => candidate.id === nodeId);
      if (node === undefined || hostIds.has(nodeId)) {
        continue;
      }
      const hostId = node.hostId !== undefined && hostIds.has(node.hostId) ? node.hostId : null;
      const hostPosition =
        hostId === null ? null : (absolute[hostId] ?? stored[hostId] ?? { x: 0, y: 0 });
      absolute[nodeId] =
        hostPosition === null ? position : toAbsolutePosition(position, hostPosition);
    }

    // Sizes come from the layout before the drop, so a node cannot enlarge the host it is leaving.
    const bounds = listHostBounds(current, stored).map((host) => ({
      ...host,
      ...(absolute[host.hostId] ?? {}),
    }));
    const hostChanges: EditorCommand[] = [];
    for (const [nodeId, position] of Object.entries(absolute)) {
      const node = current.nodes.find((candidate) => candidate.id === nodeId);
      if (node === undefined || hostIds.has(nodeId)) {
        continue;
      }
      const size = measurements[nodeId] ?? ESTIMATED_NODE_SIZE;
      const newHostId = findHostAtPoint(calculateCenter(position, size), bounds);
      const currentHostId =
        node.hostId !== undefined && hostIds.has(node.hostId) ? node.hostId : null;
      if (newHostId !== currentHostId) {
        hostChanges.push(createSetNodeHostCommand(nodeId, newHostId));
      }
    }

    execute(composeCommands("Move nodes", [createMoveNodesCommand(absolute), ...hostChanges]));
    setDraggingPositions({});
  }

  function handleComponentDropped(componentType: string, position: NodePosition) {
    const definition = componentRegistry
      .list()
      .find((candidate) => candidate.type === componentType);
    if (definition === undefined) {
      return;
    }
    const { architecture: current, layout } = useDocumentStore.getState().draft;
    const bounds = listHostBounds(current, layout.nodePositions);
    const hostId =
      definition.category === HOST_CATEGORY
        ? null
        : findHostAtPoint(calculateCenter(position, ESTIMATED_NODE_SIZE), bounds);
    execute(
      createAddNodeCommand({
        definition,
        position,
        baseName: i18n.tOr(`component.${definition.type}.name`, definition.displayName),
        ...(hostId === null ? {} : { hostId }),
      }),
    );
  }

  return (
    <ArchitectureCanvas
      isLocked={isLocked}
      nodes={nodes}
      fitViewRequestId={fitViewRequestId}
      edges={edges}
      onNodesChange={handleNodesChange}
      onEdgesChange={handleEdgesChange}
      isValidConnection={(connection) => evaluateConnection(connection).isValid}
      onConnect={(connection) => {
        const result = evaluateConnection(connection);
        if (!result.isValid) {
          showNotice(translateConnectionRejection(result, i18n));
          return;
        }
        dismissNotice();
        execute(
          createAddEdgeCommand({
            sourceNodeId: connection.source,
            sourcePortId: connection.sourceHandle ?? "",
            targetNodeId: connection.target,
            targetPortId: connection.targetHandle ?? "",
            portKind: result.portKind,
          }),
        );
      }}
      onConnectionRejected={(connection) => {
        const result = evaluateConnection(connection);
        if (!result.isValid) {
          showNotice(translateConnectionRejection(result, i18n));
        }
      }}
      overlay={notice === null ? null : <CanvasNotice message={notice} onDismiss={dismissNotice} />}
      onNodesDragStop={commitDrag}
      onComponentDropped={handleComponentDropped}
    />
  );
}
