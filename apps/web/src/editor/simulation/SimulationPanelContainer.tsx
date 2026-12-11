import { mapGraphToSimulationInput, validateProjectDraft } from "@scalelab/application";
import { useCallback } from "react";
import { useSimulationStore } from "../../simulation";
import { componentRegistry } from "../component-registry";
import { selectDraft, useDocumentStore } from "../state/document-store";
import { SimulationPanel } from "./SimulationPanel";

export function SimulationPanelContainer() {
  const draft = useDocumentStore(selectDraft);
  const status = useSimulationStore((state) => state.status);
  const progress = useSimulationStore((state) => state.progress);
  const frames = useSimulationStore((state) => state.frames);
  const start = useSimulationStore((state) => state.start);
  const canRun = validateProjectDraft(draft, componentRegistry).length === 0;

  const nameOfNode = useCallback(
    (nodeId: string) => draft.architecture.nodes.find((node) => node.id === nodeId)?.name ?? nodeId,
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
    />
  );
}
