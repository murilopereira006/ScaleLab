import { useState } from "react";
import { useI18n } from "../../../i18n";
import type { FlowSummary } from "./flow-summary";

interface FlowTextAlternativeProps {
  /** Id the canvas points to with `aria-describedby`. */
  readonly id: string;
  readonly summary: FlowSummary;
}

/**
 * What the canvas shows, as text, for screen readers: one sentence for the whole diagram and one
 * for each component. It is not a live region, so it does not interrupt anyone at every step; a
 * button announces the current state when asked.
 */
export function FlowTextAlternative({ id, summary }: FlowTextAlternativeProps) {
  const { t, formatNumber } = useI18n();
  const [announcement, setAnnouncement] = useState("");
  const number = (value: number) => formatNumber(value, { maximumFractionDigits: 1 });

  const overall = t("sim.alt.overall", {
    time: number(summary.timeMs / 1000),
    count: summary.nodes.length,
    down: summary.downCount,
    saturated: summary.saturatedCount,
  });

  return (
    <div id={id} className="flex flex-col gap-1 text-sm">
      <h4 className="font-semibold">{t("sim.alt.heading")}</h4>
      <button
        type="button"
        onClick={() => {
          setAnnouncement(overall);
        }}
        className="w-fit rounded border border-border bg-surface-raised px-3 py-1 font-medium"
      >
        {t("sim.alt.announce")}
      </button>
      <p>{overall}</p>
      <ul>
        {summary.nodes.map((node) => (
          <li key={node.id}>
            {node.addedLive ? `${t("sim.flow.addedLive")}: ` : null}
            {node.down
              ? t("sim.alt.nodeDown", { name: node.name })
              : t("sim.alt.node", {
                  name: node.name,
                  status: t(`preview.status.${node.status}`),
                  utilization: formatNumber(node.utilization, {
                    style: "percent",
                    maximumFractionDigits: 0,
                  }),
                  queue: number(node.queued),
                  source: t(node.simulated ? "sim.source.simulated" : "sim.source.estimated"),
                })}
            {node.sends.map((target) => (
              <span key={target.name}>
                {" "}
                {t("sim.alt.sends", {
                  rate: number(target.ratePerSecond),
                  target: target.name,
                })}
              </span>
            ))}
          </li>
        ))}
      </ul>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
