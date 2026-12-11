import type { HybridFrame } from "@scalelab/hybrid-engine";
import type { UtilizationStatus } from "@scalelab/simulation-core";
import { useI18n } from "../../i18n";
import { STATUS_SYMBOL, buildSaturationCells, queueBar } from "./saturation";

interface SaturationViewProps {
  readonly frame: HybridFrame | undefined;
  readonly nameOfNode: (nodeId: string) => string;
  /** Nodes that are down now. */
  readonly downNodeIds?: readonly string[];
}

const STATUS_CLASS: Readonly<Record<UtilizationStatus, string>> = {
  idle: "border-border text-content-muted",
  ok: "border-success",
  high: "border-warning",
  saturated: "border-danger",
};

/** Stripes for a saturated node and dots for a high one: a sign beyond color. */
const STATUS_PATTERN: Readonly<Record<UtilizationStatus, string | undefined>> = {
  idle: undefined,
  ok: undefined,
  high: "radial-gradient(currentColor 1px, transparent 1.5px) 0 0 / 6px 6px",
  saturated: "repeating-linear-gradient(135deg, currentColor 0 2px, transparent 2px 6px)",
};

/**
 * One tile for each node, with its utilization and its queue. The status is written out and has
 * a symbol and a pattern, so it does not depend on color. Figures of fluid nodes are estimates.
 */
export function SaturationView({ frame, nameOfNode, downNodeIds = [] }: SaturationViewProps) {
  const { t, formatNumber } = useI18n();
  const cells = frame === undefined ? [] : buildSaturationCells(frame, downNodeIds);

  return (
    <section aria-labelledby="sim-saturation-heading" className="flex flex-col gap-2">
      <h3 id="sim-saturation-heading" className="font-semibold">
        {t("sim.saturation.heading")}
      </h3>
      {cells.length === 0 ? (
        <p className="text-content-muted">{t("sim.waiting")}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {cells.map((cell) => {
            const percent = Math.min(cell.utilization, 1) * 100;
            const marks = queueBar(cell.queued);
            const source = t(
              cell.mode === "discrete" ? "sim.source.simulated" : "sim.source.estimated",
            );
            const pattern = STATUS_PATTERN[cell.status];
            return (
              <li
                key={cell.nodeId}
                data-status={cell.down ? "down" : cell.status}
                className={`flex flex-col gap-1 rounded border-2 bg-surface-raised p-2 ${cell.down ? "border-dashed border-danger" : STATUS_CLASS[cell.status]}`}
              >
                <span className="font-medium text-content">{nameOfNode(cell.nodeId)}</span>
                <span className="text-content">
                  <span aria-hidden="true">{cell.down ? "⛔" : STATUS_SYMBOL[cell.status]} </span>
                  {cell.down ? t("sim.saturation.down") : t(`preview.status.${cell.status}`)}
                  {" · "}
                  {formatNumber(cell.utilization, { style: "percent", maximumFractionDigits: 0 })}
                </span>
                <span
                  aria-hidden="true"
                  className="block h-2 w-full overflow-hidden rounded bg-surface-sunken"
                >
                  <span
                    className="block h-full bg-current"
                    style={{
                      width: `${String(percent)}%`,
                      ...(pattern === undefined ? {} : { backgroundImage: pattern }),
                    }}
                  />
                </span>
                <span className="text-sm text-content">
                  {t("sim.saturation.queue", {
                    calls: formatNumber(cell.queued, { maximumFractionDigits: 1 }),
                  })}
                  {marks === "" ? null : (
                    <span aria-hidden="true" className="ml-1 tracking-tighter">
                      {marks}
                    </span>
                  )}
                </span>
                {cell.rejectionsPerSecond > 0 ? (
                  <span className="text-sm text-content">
                    {t("sim.saturation.rejecting", {
                      rate: formatNumber(cell.rejectionsPerSecond, { maximumFractionDigits: 1 }),
                    })}
                  </span>
                ) : null}
                <span className="text-sm text-content-muted">{source}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
