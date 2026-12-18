import { mapGraphToSimulationInput, validateProjectDraft } from "@scalelab/application";
import { useSimulationStore } from "../../../simulation";
import { componentRegistry } from "../../component-registry";
import { selectDraft, useDocumentStore } from "../../state/document-store";
import { useUiStore } from "../../state/ui-store";

/** What the run controls show and do, wired to the run and to the project. */
export function useRunControls() {
  const draft = useDocumentStore(selectDraft);
  const status = useSimulationStore((state) => state.status);
  const runningSpeed = useSimulationStore((state) => state.speed);
  const start = useSimulationStore((state) => state.start);
  const pause = useSimulationStore((state) => state.pause);
  const resume = useSimulationStore((state) => state.resume);
  const cancel = useSimulationStore((state) => state.cancel);
  const setRunningSpeed = useSimulationStore((state) => state.setSpeed);
  const plannedSpeed = useUiStore((state) => state.plannedRunSpeed);
  const setPlannedSpeed = useUiStore((state) => state.setPlannedRunSpeed);
  const canRun = validateProjectDraft(draft, componentRegistry).length === 0;

  return {
    status,
    canRun,
    speed: status === "idle" ? plannedSpeed : runningSpeed,
    onRun: () => {
      start(mapGraphToSimulationInput(draft), {
        speed: plannedSpeed,
        // What the project saved goes into the run, so that the experiment is the same.
        interventions: draft.interventions,
      });
    },
    onPause: pause,
    onResume: resume,
    onStop: cancel,
    onSpeed: (factor: number) => {
      setPlannedSpeed(factor);
      setRunningSpeed(factor);
    },
  };
}
