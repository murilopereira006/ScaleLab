import { mapGraphToSimulationInput, validateProjectDraft } from "@scalelab/application";
import { useCallback, useMemo } from "react";
import { useSimulationStore } from "../../simulation";
import { componentRegistry } from "../component-registry";
import { selectDraft, useDocumentStore } from "../state/document-store";
import { SimulationPanel } from "./SimulationPanel";

export function SimulationPanelContainer() {
  const draft = useDocumentStore(selectDraft);
  const status = useSimulationStore((state) => state.status);
  const progress = useSimulationStore((state) => state.progress);
  const frames = useSimulationStore((state) => state.frames);
  const traces = useSimulationStore((state) => state.traces);
  const speed = useSimulationStore((state) => state.speed);
  const start = useSimulationStore((state) => state.start);
  const canRun = validateProjectDraft(draft, componentRegistry).length === 0;

  const nameOfNode = useCallback(
    (nodeId: string) => draft.architecture.nodes.find((node) => node.id === nodeId)?.name ?? nodeId,
    [draft],
  );

  const nameOfClass = useCallback(
    (classId: string) =>
      draft.requestClasses.find((entry) => entry.id === classId)?.name ?? classId,
    [draft],
  );

  const graph = useMemo(
    () => ({
      nodes: draft.architecture.nodes.map((node) => ({ id: node.id, name: node.name })),
      edges: draft.architecture.edges.map((edge) => ({
        id: edge.id,
        from: edge.sourceNodeId,
        to: edge.targetNodeId,
      })),
      positions: draft.layout.nodePositions,
    }),
    [draft],
  );

  return (
    <SimulationPanel
      status={status}
      progress={progress}
      frames={frames}
      canRun={canRun}
      onRun={() => {
        start(mapGraphToSimulationInput(draft));
      }}
      nameOfNode={nameOfNode}
      nameOfClass={nameOfClass}
      traces={traces}
      speed={speed}
      graph={graph}
    />
  );
}
