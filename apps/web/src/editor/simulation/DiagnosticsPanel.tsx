import { useI18n } from "../../i18n";
import type { EngineDiagnostics } from "../../simulation";

interface DiagnosticsPanelProps {
  readonly diagnostics: EngineDiagnostics | null;
}

/**
 * A panel for developers: how long the run took, how many events the engine processed, how much
 * memory the worker holds and which engine version made the numbers. It measures the work of
 * the engine, not the system being simulated, and it starts closed.
 */
export function DiagnosticsPanel({ diagnostics }: DiagnosticsPanelProps) {
  const { t, formatNumber } = useI18n();
  const number = (value: number, digits = 1) =>
    formatNumber(value, { maximumFractionDigits: digits });

  return (
    <details className="rounded border border-border p-2">
      <summary className="cursor-pointer font-semibold">{t("sim.diagnostics.heading")}</summary>
      <p className="mt-2 text-sm text-content-muted">{t("sim.diagnostics.note")}</p>
      {diagnostics === null ? (
        <p className="mt-2">{t("sim.diagnostics.empty")}</p>
      ) : (
        <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          <dt>{t("sim.diagnostics.engine")}</dt>
          <dd>
            {t("sim.diagnostics.engineValue", {
              name: diagnostics.engine.name,
              version: diagnostics.engine.version,
            })}
          </dd>
          <dt>{t("sim.diagnostics.models")}</dt>
          <dd>
            {Object.entries(diagnostics.engine.modelVersions)
              .map(([model, version]) => `${model} ${version}`)
              .join(", ")}
          </dd>
          <dt>{t("sim.diagnostics.wall")}</dt>
          <dd>{t("sim.diagnostics.seconds", { value: number(diagnostics.wallMs / 1000) })}</dd>
          <dt>{t("sim.diagnostics.compute")}</dt>
          <dd>
            {t("sim.diagnostics.computeValue", {
              value: number(diagnostics.computeMs / 1000, 2),
              share: number(
                diagnostics.wallMs > 0 ? (diagnostics.computeMs / diagnostics.wallMs) * 100 : 0,
                0,
              ),
            })}
          </dd>
          <dt>{t("sim.diagnostics.virtual")}</dt>
          <dd>
            {t("sim.diagnostics.seconds", { value: number(diagnostics.virtualMs / 1000) })}
            {diagnostics.wallMs > 0
              ? ` (${t("sim.diagnostics.ratio", {
                  ratio: number(diagnostics.virtualMs / diagnostics.wallMs),
                })})`
              : null}
          </dd>
          <dt>{t("sim.diagnostics.steps")}</dt>
          <dd>
            {t("sim.diagnostics.stepsValue", {
              run: diagnostics.stepsRun,
              count: diagnostics.stepCount,
            })}
          </dd>
          <dt>{t("sim.diagnostics.events")}</dt>
          <dd>
            {t("sim.diagnostics.eventsValue", {
              events: number(diagnostics.eventsProcessed, 0),
              rate:
                diagnostics.computeMs > 0
                  ? number((diagnostics.eventsProcessed / diagnostics.computeMs) * 1000, 0)
                  : "0",
            })}
          </dd>
          <dt>{t("sim.diagnostics.memory")}</dt>
          <dd>
            {diagnostics.heapBytes === null
              ? t("sim.diagnostics.memoryUnknown")
              : t("sim.diagnostics.memoryValue", {
                  value: number(diagnostics.heapBytes / 1_048_576),
                })}
          </dd>
        </dl>
      )}
    </details>
  );
}
