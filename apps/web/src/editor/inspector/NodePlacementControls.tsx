import { useId, useState } from "react";
import { useI18n } from "../../i18n";

export interface PortOption {
  readonly id: string;
  readonly name: string;
  /** What the port carries, in words ("request", "SQL query"...). */
  readonly kind: string;
}

export interface TargetOption {
  readonly id: string;
  readonly name: string;
  readonly inputs: readonly PortOption[];
}

export interface HostOption {
  readonly id: string;
  readonly name: string;
}

interface NodePlacementControlsProps {
  /** Output ports of the selected component, to connect from. */
  readonly outputs: readonly PortOption[];
  readonly targets: readonly TargetOption[];
  /** Servers the component can be placed on; empty for a component that is itself a server. */
  readonly hosts: readonly HostOption[];
  readonly currentHostId: string | null;
  readonly onSetHost: (hostId: string | null) => void;
  /** Tries the connection: returns why it was refused, or null when it was made. */
  readonly onConnect: (
    sourcePortId: string,
    targetNodeId: string,
    targetPortId: string,
  ) => string | null;
}

const FIELD = "rounded border border-border bg-surface px-2 py-1 text-content";
const BUTTON = "rounded border border-border px-2 py-1 disabled:opacity-50";

/**
 * Connecting components and placing them on a server without dragging: the same operations as
 * the canvas, with the same rules, for keyboard and screen reader users, and for anyone who
 * finds a drag hard. The rules are the ones of the canvas, so a connection that cannot be made
 * there is refused here with the same reason.
 */
export function NodePlacementControls({
  outputs,
  targets,
  hosts,
  currentHostId,
  onSetHost,
  onConnect,
}: NodePlacementControlsProps) {
  const { t } = useI18n();
  const hostId = useId();
  const [sourcePortId, setSourcePortId] = useState("");
  const [targetNodeId, setTargetNodeId] = useState("");
  const [targetPortId, setTargetPortId] = useState("");
  const [answer, setAnswer] = useState<{ readonly ok: boolean; readonly text: string } | null>(
    null,
  );

  const source = outputs.find((port) => port.id === sourcePortId) ?? outputs[0];
  const target = targets.find((candidate) => candidate.id === targetNodeId) ?? targets[0];
  const targetPort = target?.inputs.find((port) => port.id === targetPortId) ?? target?.inputs[0];
  const canConnect = source !== undefined && target !== undefined && targetPort !== undefined;

  return (
    <section aria-labelledby={`${hostId}-heading`} className="flex flex-col gap-3">
      <h4 id={`${hostId}-heading`} className="font-medium">
        {t("placement.title")}
      </h4>
      <p className="text-xs text-content-muted">{t("placement.note")}</p>

      {hosts.length === 0 ? null : (
        <div className="flex flex-col gap-1">
          <label htmlFor={hostId} className="text-content-muted">
            {t("placement.host")}
          </label>
          <select
            id={hostId}
            className={FIELD}
            value={currentHostId ?? ""}
            onChange={(event) => {
              onSetHost(event.target.value === "" ? null : event.target.value);
            }}
          >
            <option value="">{t("placement.noHost")}</option>
            {hosts.map((host) => (
              <option key={host.id} value={host.id}>
                {host.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {outputs.length === 0 ? (
        <p className="text-xs text-content-muted">{t("placement.noOutputs")}</p>
      ) : targets.length === 0 ? (
        <p className="text-xs text-content-muted">{t("placement.noTargets")}</p>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canConnect) {
              return;
            }
            const refusal = onConnect(source.id, target.id, targetPort.id);
            setAnswer(
              refusal === null
                ? { ok: true, text: t("placement.connected", { target: target.name }) }
                : { ok: false, text: refusal },
            );
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-content-muted">{t("placement.from")}</span>
            <select
              className={FIELD}
              value={source?.id ?? ""}
              onChange={(event) => {
                setSourcePortId(event.target.value);
                setAnswer(null);
              }}
            >
              {outputs.map((port) => (
                <option key={port.id} value={port.id}>
                  {t("placement.portOption", { name: port.name, kind: port.kind })}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-content-muted">{t("placement.to")}</span>
            <select
              className={FIELD}
              value={target?.id ?? ""}
              onChange={(event) => {
                setTargetNodeId(event.target.value);
                setTargetPortId("");
                setAnswer(null);
              }}
            >
              {targets.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-content-muted">{t("placement.toPort")}</span>
            <select
              className={FIELD}
              value={targetPort?.id ?? ""}
              onChange={(event) => {
                setTargetPortId(event.target.value);
                setAnswer(null);
              }}
            >
              {(target?.inputs ?? []).map((port) => (
                <option key={port.id} value={port.id}>
                  {t("placement.portOption", { name: port.name, kind: port.kind })}
                </option>
              ))}
            </select>
          </label>
          <div>
            <button type="submit" className={BUTTON} disabled={!canConnect}>
              {t("placement.connect")}
            </button>
          </div>
          {answer === null ? null : (
            <p role={answer.ok ? "status" : "alert"} className={answer.ok ? "" : "text-danger"}>
              {answer.text}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
