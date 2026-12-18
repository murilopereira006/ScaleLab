import { useId, useState } from "react";
import { useI18n } from "../../i18n";
import type { AcceptedIntervention, AnalysisFailure } from "../../simulation";
import {
  downNodeIds,
  failableNodes,
  scalableNodes,
  type ControlNode,
  type LiveAction,
} from "./intervention-controls";

interface InterventionControlsProps {
  readonly nodes: readonly ControlNode[];
  /** Interventions the run accepted, to know which nodes are down. */
  readonly accepted: readonly AcceptedIntervention[];
  readonly rejected: readonly AnalysisFailure[];
  readonly nameOfNode: (nodeId: string) => string;
  /** True while the run is going on or paused: only then can it be changed. */
  readonly enabled: boolean;
  /** True once a run has ended, so the note asks for a new run instead of a first one. */
  readonly hasEnded?: boolean;
  readonly onIntervene: (action: LiveAction) => void;
  /** Places a cache can be added to, as the names of the two components. */
  readonly cachePoints: readonly CachePointOption[];
  readonly cacheDefaults: CacheForm;
  readonly onAddCache: (point: CachePointOption, form: CacheForm) => void;
}

export interface CachePointOption {
  readonly afterNodeId: string;
  readonly beforeNodeId: string;
}

/** What the viewer sets for a new cache; the rest comes from the defaults of the component. */
export interface CacheForm {
  readonly memoryMegabytes: number;
  readonly keyspaceSize: number;
  /** Seconds an item lives, or null when it never expires. */
  readonly ttlSeconds: number | null;
}

type LiveNoteKey = "sim.live.note" | "sim.live.ended" | "sim.live.disabled";

function liveNoteKey(enabled: boolean, hasEnded: boolean): LiveNoteKey {
  if (enabled) {
    return "sim.live.note";
  }
  return hasEnded ? "sim.live.ended" : "sim.live.disabled";
}

const BUTTON =
  "rounded border border-border bg-surface-raised px-3 py-1 font-medium disabled:opacity-50";
const FIELD = "rounded border border-border bg-surface-raised px-2 py-1";

/**
 * Changes to a run that is going on: take a component down or bring it back, and scale the
 * application servers and workers, the only components with replicas to scale. Each change goes
 * through the intervention log of the run, so the seed and the log still describe it entirely.
 */
export function InterventionControls({
  nodes,
  accepted,
  rejected,
  enabled,
  hasEnded = false,
  onIntervene,
  cachePoints,
  cacheDefaults,
  onAddCache,
  nameOfNode,
}: InterventionControlsProps) {
  const { t } = useI18n();
  const ids = {
    fail: useId(),
    recover: useId(),
    scale: useId(),
    replicas: useId(),
    cachePoint: useId(),
    cacheMemory: useId(),
    cacheKeys: useId(),
    cacheTtl: useId(),
  };
  const [cachePointKey, setCachePointKey] = useState("");
  const [cacheMemory, setCacheMemory] = useState(String(cacheDefaults.memoryMegabytes));
  const [cacheKeys, setCacheKeys] = useState(String(cacheDefaults.keyspaceSize));
  const [cacheTtl, setCacheTtl] = useState(
    cacheDefaults.ttlSeconds === null ? "" : String(cacheDefaults.ttlSeconds),
  );
  const pointKey = (point: CachePointOption) => `${point.afterNodeId}>${point.beforeNodeId}`;
  const cachePoint =
    cachePoints.find((point) => pointKey(point) === cachePointKey) ?? cachePoints[0];
  const memoryValue = Number(cacheMemory);
  const keysValue = Number(cacheKeys);
  const ttlValue = cacheTtl.trim() === "" ? null : Number(cacheTtl);
  const validCache =
    Number.isFinite(memoryValue) &&
    memoryValue > 0 &&
    Number.isInteger(keysValue) &&
    keysValue > 0 &&
    (ttlValue === null || (Number.isFinite(ttlValue) && ttlValue > 0));
  const failable = failableNodes(nodes);
  const down = downNodeIds(accepted);
  const downNodes = nodes.filter((node) => down.includes(node.id));
  const scalable = scalableNodes(nodes);
  const [failId, setFailId] = useState("");
  const [recoverId, setRecoverId] = useState("");
  const [scaleId, setScaleId] = useState("");
  const [replicas, setReplicas] = useState("");
  const failTarget = failable.find((node) => node.id === failId) ?? failable[0];
  const recoverTarget = downNodes.find((node) => node.id === recoverId) ?? downNodes[0];
  const scaleTarget = scalable.find((node) => node.id === scaleId) ?? scalable[0];
  const replicasValue = Number(replicas === "" ? (scaleTarget?.replicas ?? 1) : replicas);
  const validReplicas = Number.isInteger(replicasValue) && replicasValue >= 1;

  return (
    <section aria-labelledby="sim-live-heading" className="flex flex-col gap-3">
      <h3 id="sim-live-heading" className="font-semibold">
        {t("sim.live.heading")}
      </h3>
      <p className="text-sm text-content-muted">{t(liveNoteKey(enabled, hasEnded))}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={ids.fail} className="flex flex-col gap-1">
          {t("sim.live.fail.node")}
          <select
            id={ids.fail}
            className={FIELD}
            value={failTarget?.id ?? ""}
            onChange={(event) => {
              setFailId(event.target.value);
            }}
          >
            {failable.map((node) => (
              <option key={node.id} value={node.id}>
                {node.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={BUTTON}
          disabled={!enabled || failTarget === undefined || down.includes(failTarget.id)}
          onClick={() => {
            if (failTarget !== undefined) {
              onIntervene({ kind: "fail-node", nodeId: failTarget.id });
            }
          }}
        >
          {t("sim.live.fail.action")}
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={ids.recover} className="flex flex-col gap-1">
          {t("sim.live.recover.node")}
          <select
            id={ids.recover}
            className={FIELD}
            value={recoverTarget?.id ?? ""}
            disabled={downNodes.length === 0}
            onChange={(event) => {
              setRecoverId(event.target.value);
            }}
          >
            {downNodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={BUTTON}
          disabled={!enabled || recoverTarget === undefined}
          onClick={() => {
            if (recoverTarget !== undefined) {
              onIntervene({ kind: "recover-node", nodeId: recoverTarget.id });
            }
          }}
        >
          {t("sim.live.recover.action")}
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={ids.scale} className="flex flex-col gap-1">
          {t("sim.live.scale.node")}
          <select
            id={ids.scale}
            className={FIELD}
            value={scaleTarget?.id ?? ""}
            disabled={scalable.length === 0}
            onChange={(event) => {
              setScaleId(event.target.value);
              setReplicas("");
            }}
          >
            {scalable.map((node) => (
              <option key={node.id} value={node.id}>
                {node.name}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={ids.replicas} className="flex flex-col gap-1">
          {t("sim.live.scale.replicas")}
          <input
            id={ids.replicas}
            type="number"
            min={1}
            step={1}
            className={`${FIELD} w-24`}
            value={replicas === "" ? String(scaleTarget?.replicas ?? 1) : replicas}
            disabled={scaleTarget === undefined}
            onChange={(event) => {
              setReplicas(event.target.value);
            }}
          />
        </label>
        <button
          type="button"
          className={BUTTON}
          disabled={!enabled || scaleTarget === undefined || !validReplicas}
          onClick={() => {
            if (scaleTarget !== undefined && validReplicas) {
              onIntervene({
                kind: "scale-node-replicas",
                nodeId: scaleTarget.id,
                replicas: replicasValue,
              });
            }
          }}
        >
          {t("sim.live.scale.action")}
        </button>
      </div>
      <p className="text-sm text-content-muted">{t("sim.live.scale.limit")}</p>
      <fieldset className="flex flex-col gap-2 rounded border border-border p-2">
        <legend className="px-1 font-medium">{t("sim.live.cache.legend")}</legend>
        {cachePoints.length === 0 ? (
          <p className="text-sm text-content-muted">{t("sim.live.cache.none")}</p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <label htmlFor={ids.cachePoint} className="flex flex-col gap-1">
              {t("sim.live.cache.where")}
              <select
                id={ids.cachePoint}
                className={FIELD}
                value={cachePoint === undefined ? "" : pointKey(cachePoint)}
                onChange={(event) => {
                  setCachePointKey(event.target.value);
                }}
              >
                {cachePoints.map((point) => (
                  <option key={pointKey(point)} value={pointKey(point)}>
                    {t("sim.live.cache.option", {
                      backend: nameOfNode(point.beforeNodeId),
                      caller: nameOfNode(point.afterNodeId),
                    })}
                  </option>
                ))}
              </select>
            </label>
            <label htmlFor={ids.cacheMemory} className="flex flex-col gap-1">
              {t("sim.live.cache.memory")}
              <input
                id={ids.cacheMemory}
                type="number"
                min={0}
                className={`${FIELD} w-28`}
                value={cacheMemory}
                onChange={(event) => {
                  setCacheMemory(event.target.value);
                }}
              />
            </label>
            <label htmlFor={ids.cacheKeys} className="flex flex-col gap-1">
              {t("sim.live.cache.keys")}
              <input
                id={ids.cacheKeys}
                type="number"
                min={1}
                step={1}
                className={`${FIELD} w-32`}
                value={cacheKeys}
                onChange={(event) => {
                  setCacheKeys(event.target.value);
                }}
              />
            </label>
            <label htmlFor={ids.cacheTtl} className="flex flex-col gap-1">
              {t("sim.live.cache.ttl")}
              <input
                id={ids.cacheTtl}
                type="number"
                min={0}
                placeholder={t("sim.live.cache.never")}
                className={`${FIELD} w-28`}
                value={cacheTtl}
                onChange={(event) => {
                  setCacheTtl(event.target.value);
                }}
              />
            </label>
            <button
              type="button"
              className={BUTTON}
              disabled={!enabled || cachePoint === undefined || !validCache}
              onClick={() => {
                if (cachePoint !== undefined && validCache) {
                  onAddCache(cachePoint, {
                    memoryMegabytes: memoryValue,
                    keyspaceSize: keysValue,
                    ttlSeconds: ttlValue,
                  });
                }
              }}
            >
              {t("sim.live.cache.action")}
            </button>
          </div>
        )}
        <p className="text-sm text-content-muted">{t("sim.live.cache.limit")}</p>
      </fieldset>
      {rejected.length === 0 ? null : (
        <ul role="alert" className="text-sm text-danger">
          {rejected.map((failure, index) => (
            <li key={`${String(index)}-${failure.message}`}>{failure.message}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
