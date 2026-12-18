import type { HybridFrame } from "@scalelab/hybrid-engine";
import type { RequestTrace, SyntheticLogEntry } from "@scalelab/simulation-core";
import { useI18n } from "../../i18n";
import type { AcceptedIntervention, EngineDiagnostics, SimulationStatus } from "../../simulation";
import { FlowView } from "./flow/FlowView";
import type { FlowEdge, FlowNode, Point } from "./flow/flow-graph";
import { SaturationView } from "./SaturationView";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { FailureView } from "./FailureView";
import { buildOutages } from "./failures";
import { WaterfallView } from "./WaterfallView";
import {
  InterventionControls,
  type CacheForm,
  type CachePointOption,
} from "./InterventionControls";
import type { ControlNode, LiveAction } from "./intervention-controls";
import type { AnalysisFailure } from "../../simulation";
import { TimelineControls } from "./TimelineControls";
import { LiveDashboard } from "./LiveDashboard";

interface SimulationPanelProps {
  readonly status: SimulationStatus;
  readonly progress: {
    readonly timeMs: number;
    readonly stepIndex: number;
    readonly stepCount: number;
  } | null;
  readonly frames: readonly HybridFrame[];
  /** False while the project is missing something a simulation needs. */
  readonly canRun: boolean;
  readonly onRun: () => void;
  readonly onPause: () => void;
  readonly onResume: () => void;
  readonly onStop: () => void;
  readonly onSpeed: (factor: number) => void;
  readonly durationMs: number;
  readonly interventions: readonly AcceptedIntervention[];
  readonly rejectedInterventions: readonly AnalysisFailure[];
  readonly controlNodes: readonly ControlNode[];
  readonly onIntervene: (action: LiveAction) => void;
  readonly cachePoints: readonly CachePointOption[];
  readonly cacheDefaults: CacheForm;
  readonly onAddCache: (point: CachePointOption, form: CacheForm) => void;
  readonly nameOfNode: (nodeId: string) => string;
  readonly nameOfClass: (requestClassId: string) => string;
  readonly traces: readonly RequestTrace[];
  readonly logs: readonly SyntheticLogEntry[];
  readonly diagnostics: EngineDiagnostics | null;
  /** Playback speed, in virtual milliseconds per real millisecond. */
  readonly speed: number;
  readonly graph: {
    readonly nodes: readonly FlowNode[];
    readonly edges: readonly FlowEdge[];
    readonly positions: Readonly<Record<string, Point | undefined>>;
  };
}

export function SimulationPanel({
  status,
  progress,
  frames,
  canRun,
  onRun,
  onPause,
  onResume,
  onStop,
  onSpeed,
  durationMs,
  interventions,
  rejectedInterventions,
  controlNodes,
  onIntervene,
  cachePoints,
  cacheDefaults,
  onAddCache,
  nameOfNode,
  nameOfClass,
  traces,
  logs,
  diagnostics,
  speed,
  graph,
}: SimulationPanelProps) {
  const { t, formatNumber } = useI18n();
  const outages = buildOutages(interventions);
  const downIds = outages.filter((outage) => outage.upAtMs === null).map((outage) => outage.nodeId);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-content-muted">{t("sim.label")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onRun}
          disabled={!canRun}
          className="rounded border border-border bg-surface-raised px-3 py-1 font-medium disabled:opacity-50"
        >
          {t("sim.run")}
        </button>
        <p role="status">
          {t(`sim.status.${status}`)}
          {progress === null
            ? null
            : ` · ${t("sim.progress", {
                step: progress.stepIndex,
                steps: progress.stepCount,
                time: formatNumber(progress.timeMs / 1000, { maximumFractionDigits: 1 }),
              })}`}
        </p>
        {canRun ? null : <p className="text-content-muted">{t("sim.incomplete")}</p>}
      </div>
      <TimelineControls
        status={status}
        speed={speed}
        timeMs={progress?.timeMs ?? 0}
        durationMs={durationMs}
        interventions={interventions}
        nameOfNode={nameOfNode}
        onPause={onPause}
        onResume={onResume}
        onStop={onStop}
        onSpeed={onSpeed}
      />
      <InterventionControls
        nodes={controlNodes}
        accepted={interventions}
        rejected={rejectedInterventions}
        enabled={status === "running" || status === "paused"}
        hasEnded={status === "done" || status === "cancelled"}
        onIntervene={onIntervene}
        cachePoints={cachePoints}
        cacheDefaults={cacheDefaults}
        onAddCache={onAddCache}
        nameOfNode={nameOfNode}
      />
      <FlowView
        nodes={graph.nodes}
        edges={graph.edges}
        positions={graph.positions}
        status={status}
        speed={speed}
        frame={frames[frames.length - 1]}
        downNodeIds={downIds}
      />
      <SaturationView
        frame={frames[frames.length - 1]}
        nameOfNode={nameOfNode}
        downNodeIds={downIds}
      />
      <FailureView outages={outages} logs={logs} nameOfNode={nameOfNode} />
      <WaterfallView traces={traces} nameOfNode={nameOfNode} nameOfClass={nameOfClass} />
      <LiveDashboard frames={frames} nameOfNode={nameOfNode} />
      <DiagnosticsPanel diagnostics={diagnostics} />
    </div>
  );
}
