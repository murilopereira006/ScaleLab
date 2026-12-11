import { mapGraphToSimulationInput, validateProjectDraft } from "@scalelab/application";
import { useCallback, useMemo, useRef, useState } from "react";
import { useSimulationStore } from "../../simulation";
import { componentRegistry } from "../component-registry";
import { selectDraft, useDocumentStore } from "../state/document-store";
import { buildIntervention, controlNodesOf, type LiveAction } from "./intervention-controls";
import { SimulationPanel } from "./SimulationPanel";

/** Speed a run starts at: fast enough to watch a minute of virtual time in a few seconds. */
const DEFAULT_SPEED = 5;

export function SimulationPanelContainer() {
  const draft = useDocumentStore(selectDraft);
  const status = useSimulationStore((state) => state.status);
  const progress = useSimulationStore((state) => state.progress);
  const frames = useSimulationStore((state) => state.frames);
  const traces = useSimulationStore((state) => state.traces);
  const logs = useSimulationStore((state) => state.logs);
  const diagnostics = useSimulationStore((state) => state.diagnostics);
  const speed = useSimulationStore((state) => state.speed);
  const interventions = useSimulationStore((state) => state.interventions);
  const rejectedInterventions = useSimulationStore((state) => state.rejectedInterventions);
  const intervene = useSimulationStore((state) => state.intervene);
  const nextInterventionId = useRef(1);
  const pause = useSimulationStore((state) => state.pause);
  const resume = useSimulationStore((state) => state.resume);
  const cancel = useSimulationStore((state) => state.cancel);
  const setSpeed = useSimulationStore((state) => state.setSpeed);
  // Speed of the next run, and of the one going on: a choice of the viewer, not of the model.
  const [plannedSpeed, setPlannedSpeed] = useState(DEFAULT_SPEED);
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

  const controlNodes = useMemo(
    () => (canRun ? controlNodesOf(mapGraphToSimulationInput(draft)) : []),
    [canRun, draft],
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
        start(mapGraphToSimulationInput(draft), { speed: plannedSpeed });
      }}
      nameOfNode={nameOfNode}
      nameOfClass={nameOfClass}
      traces={traces}
      logs={logs}
      diagnostics={diagnostics}
      speed={status === "idle" ? plannedSpeed : speed}
      durationMs={draft.workload?.durationMs ?? 0}
      interventions={interventions}
      rejectedInterventions={rejectedInterventions}
      controlNodes={controlNodes}
      onIntervene={(action: LiveAction) => {
        const id = `live-${String(nextInterventionId.current)}`;
        nextInterventionId.current += 1;
        intervene(buildIntervention(id, progress?.timeMs ?? 0, action));
      }}
      onPause={pause}
      onResume={resume}
      onStop={cancel}
      onSpeed={(factor) => {
        setPlannedSpeed(factor);
        setSpeed(factor);
      }}
      graph={graph}
    />
  );
}
