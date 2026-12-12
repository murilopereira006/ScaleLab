import {
  createAddCacheIntervention,
  listCacheInsertionPoints,
  mapGraphToSimulationInput,
  validateProjectDraft,
} from "@scalelab/application";
import { cacheDefinition } from "@scalelab/component-catalog";
import { useCallback, useMemo, useRef, useState } from "react";
import { useSimulationStore } from "../../simulation";
import { componentRegistry } from "../component-registry";
import { selectDraft, useDocumentStore } from "../state/document-store";
import { useI18n } from "../../i18n";
import type { CacheForm, CachePointOption } from "./InterventionControls";
import {
  addedNodes,
  buildIntervention,
  controlNodesOf,
  freeCachePoints,
  type LiveAction,
} from "./intervention-controls";
import { positionAddedNodes, type FlowNode } from "./flow/flow-graph";
import { SimulationPanel } from "./SimulationPanel";

/** Speed a run starts at: fast enough to watch a minute of virtual time in a few seconds. */
const DEFAULT_SPEED = 5;

const BYTES_PER_MEGABYTE = 1024 ** 2;
/** CPU a cache lookup takes: small next to the work it saves. */
const LOOKUP_CPU_MS = 0.1;
const CACHE_DEFAULTS = cacheDefinition.defaultConfig;

/** What the form starts with: the defaults of the cache component. */
const CACHE_FORM_DEFAULTS: CacheForm = {
  memoryMegabytes: CACHE_DEFAULTS.memoryBytes / BYTES_PER_MEGABYTE,
  keyspaceSize: CACHE_DEFAULTS.keyspaceSize,
  ttlSeconds: CACHE_DEFAULTS.ttlMs === null ? null : CACHE_DEFAULTS.ttlMs / 1000,
};

/** The settings of a new cache: what the viewer set and what the component's defaults give. */
function newCacheSettings(form: CacheForm, name: string) {
  return {
    name,
    cpuTimeMs: LOOKUP_CPU_MS,
    keyspaceSize: form.keyspaceSize,
    zipfExponent: CACHE_DEFAULTS.zipfExponent,
    itemSizeBytes: CACHE_DEFAULTS.itemSizeBytes,
    memoryBytes: form.memoryMegabytes * BYTES_PER_MEGABYTE,
    ttlMs: form.ttlSeconds === null ? null : form.ttlSeconds * 1000,
  };
}

export function SimulationPanelContainer() {
  const { t } = useI18n();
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
  /** An id that neither the project's interventions nor the ones sent so far use. */
  const freshInterventionId = () => {
    const taken = new Set<string>([
      ...draft.interventions.map((entry) => entry.id),
      ...interventions.map((entry) => entry.id),
    ]);
    let id = `live-${String(nextInterventionId.current)}`;
    while (taken.has(id)) {
      nextInterventionId.current += 1;
      id = `live-${String(nextInterventionId.current)}`;
    }
    nextInterventionId.current += 1;
    return id;
  };
  const pause = useSimulationStore((state) => state.pause);
  const resume = useSimulationStore((state) => state.resume);
  const cancel = useSimulationStore((state) => state.cancel);
  const setSpeed = useSimulationStore((state) => state.setSpeed);
  // Speed of the next run, and of the one going on: a choice of the viewer, not of the model.
  const [plannedSpeed, setPlannedSpeed] = useState(DEFAULT_SPEED);
  const start = useSimulationStore((state) => state.start);
  const canRun = validateProjectDraft(draft, componentRegistry).length === 0;

  const nameOfNode = useCallback(
    (nodeId: string) =>
      draft.architecture.nodes.find((node) => node.id === nodeId)?.name ??
      addedNodes(interventions).find((node) => node.id === nodeId)?.name ??
      nodeId,
    [draft, interventions],
  );

  const nameOfClass = useCallback(
    (classId: string) =>
      draft.requestClasses.find((entry) => entry.id === classId)?.name ?? classId,
    [draft],
  );

  const input = useMemo(() => (canRun ? mapGraphToSimulationInput(draft) : null), [canRun, draft]);

  const controlNodes = useMemo(
    () => [...(input === null ? [] : controlNodesOf(input)), ...addedNodes(interventions)],
    [input, interventions],
  );

  const cachePoints = useMemo(
    () =>
      input === null
        ? []
        : freeCachePoints(
            listCacheInsertionPoints(input, newCacheSettings(CACHE_FORM_DEFAULTS, "Cache")),
            interventions,
          ),
    [input, interventions],
  );

  const graph = useMemo(() => {
    const nodes: FlowNode[] = [
      ...draft.architecture.nodes.map((node): FlowNode => ({
        id: node.id,
        name: node.name,
        ...(node.hostId === undefined ? {} : { hostId: node.hostId }),
      })),
      ...interventions.flatMap((entry): FlowNode[] => {
        const action = entry.intervention?.action;
        return action?.kind === "add-cache"
          ? [
              {
                id: action.nodeId,
                name: action.name,
                addedLive: { afterId: action.afterNodeId, beforeId: action.beforeNodeId },
              },
            ]
          : [];
      }),
    ];
    return {
      nodes,
      edges: [
        ...draft.architecture.edges.map((edge) => ({
          id: edge.id,
          from: edge.sourceNodeId,
          to: edge.targetNodeId,
        })),
        ...interventions.flatMap((entry) => {
          const action = entry.intervention?.action;
          return action?.kind === "add-cache"
            ? [{ id: `add-cache:${action.nodeId}`, from: action.afterNodeId, to: action.nodeId }]
            : [];
        }),
      ],
      // Where the components added during the run are drawn is worked out here; the project's
      // own layout is never touched.
      positions: positionAddedNodes(nodes, draft.layout.nodePositions),
    };
  }, [draft, interventions]);

  return (
    <SimulationPanel
      status={status}
      progress={progress}
      frames={frames}
      canRun={canRun}
      onRun={() => {
        start(mapGraphToSimulationInput(draft), {
          speed: plannedSpeed,
          // What the project saved goes into the run, so that the experiment is the same.
          interventions: draft.interventions,
        });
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
        const id = freshInterventionId();
        intervene(buildIntervention(id, progress?.timeMs ?? 0, action));
      }}
      cachePoints={cachePoints}
      cacheDefaults={CACHE_FORM_DEFAULTS}
      onAddCache={(point: CachePointOption, form: CacheForm) => {
        if (input === null) {
          return;
        }
        const id = freshInterventionId();
        intervene(
          createAddCacheIntervention(input, {
            id,
            atVirtualTimeMs: progress?.timeMs ?? 0,
            point,
            settings: newCacheSettings(form, t("sim.live.cache.defaultName")),
          }),
        );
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
