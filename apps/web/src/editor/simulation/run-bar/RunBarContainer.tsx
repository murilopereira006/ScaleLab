import { useMemo } from "react";
import { useSimulationStore } from "../../../simulation";
import { useDocumentStore } from "../../state/document-store";
import { computeRunFigures } from "./run-figures";
import { RunBar } from "./RunBar";
import { RunControls } from "./RunControls";
import { useRunControls } from "./use-run-controls";

export function RunBarContainer() {
  const controls = useRunControls();
  const frames = useSimulationStore((state) => state.frames);
  const progress = useSimulationStore((state) => state.progress);
  const durationMs = useDocumentStore((state) => state.draft.workload?.durationMs ?? 0);
  const figures = useMemo(() => computeRunFigures(frames), [frames]);

  return (
    <RunBar
      status={controls.status}
      canRun={controls.canRun}
      figures={figures}
      timeMs={progress?.timeMs ?? 0}
      step={progress === null ? null : { index: progress.stepIndex, count: progress.stepCount }}
      durationMs={durationMs}
      controls={<RunControls {...controls} />}
    />
  );
}
