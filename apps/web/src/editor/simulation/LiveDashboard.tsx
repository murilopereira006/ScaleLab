import type { HybridFrame } from "@scalelab/hybrid-engine";
import { Suspense, lazy, useMemo } from "react";
import { useI18n } from "../../i18n";
import { buildDashboardSeries } from "./dashboard-series";
import type { LineChartSpec } from "./chart-option";

const EChartsLine = lazy(() => import("./EChartsLine"));

interface LiveDashboardProps {
  readonly frames: readonly HybridFrame[];
  readonly nameOfNode: (nodeId: string) => string;
}

type ChartSpec = Omit<LineChartSpec, "textColor" | "gridColor">;

function last<T>(values: readonly T[]): T | undefined {
  return values[values.length - 1];
}

/**
 * Charts of the run in virtual time, fed only by the aggregated steps of the simulation store.
 * Everything is labeled as simulated (or, for nodes still in fluid mode, estimated).
 */
export function LiveDashboard({ frames, nameOfNode }: LiveDashboardProps) {
  const { t, formatNumber } = useI18n();
  const series = useMemo(() => buildDashboardSeries(frames), [frames]);

  const specs = useMemo(() => {
    const timeAxisName = t("sim.axis.time");
    const common = { timesSec: series.timesSec, timeAxisName };
    const sourceOf = (mode: "fluid" | "discrete") =>
      mode === "discrete" ? t("sim.source.simulated") : t("sim.source.estimated");
    const charts: readonly {
      readonly id: string;
      readonly title: string;
      readonly unit: string;
      readonly spec: ChartSpec;
    }[] = [
      {
        id: "throughput",
        title: t("sim.chart.throughput"),
        unit: t("sim.unit.requestsPerSecond"),
        spec: {
          ...common,
          valueAxisName: t("sim.unit.requestsPerSecond"),
          percent: false,
          lines: [
            { name: t("sim.series.offered"), values: series.offeredPerSecond },
            { name: t("sim.series.completed"), values: series.completedPerSecond },
          ],
        },
      },
      {
        id: "rejections",
        title: t("sim.chart.rejections"),
        unit: t("sim.unit.requestsPerSecond"),
        spec: {
          ...common,
          valueAxisName: t("sim.unit.requestsPerSecond"),
          percent: false,
          lines: [{ name: t("sim.series.rejected"), values: series.rejectedPerSecond }],
        },
      },
      {
        id: "latency",
        title: t("sim.chart.latency"),
        unit: t("sim.unit.milliseconds"),
        spec: {
          ...common,
          valueAxisName: t("sim.unit.milliseconds"),
          percent: false,
          lines: [{ name: t("sim.series.latency"), values: series.latencyMs }],
        },
      },
      {
        id: "utilization",
        title: t("sim.chart.utilization"),
        unit: t("sim.unit.percent"),
        spec: {
          ...common,
          valueAxisName: t("sim.unit.percent"),
          percent: true,
          lines: series.nodes.map((node) => ({
            name: `${nameOfNode(node.nodeId)} (${sourceOf(node.mode)})`,
            values: node.percent,
          })),
        },
      },
    ];
    return charts;
  }, [series, nameOfNode, t]);

  if (frames.length === 0) {
    return <p className="text-content-muted">{t("sim.waiting")}</p>;
  }

  const number = (value: number | undefined | null, digits = 1) =>
    value === undefined || value === null
      ? t("sim.noValue")
      : formatNumber(value, { maximumFractionDigits: digits });

  const latest: Readonly<Record<string, string>> = {
    throughput: t("sim.latest.throughput", {
      offered: number(last(series.offeredPerSecond)),
      completed: number(last(series.completedPerSecond)),
    }),
    rejections: number(last(series.rejectedPerSecond)),
    latency: number(last(series.latencyMs)),
    utilization: series.nodes
      .map((node) => `${nameOfNode(node.nodeId)} ${number(last(node.percent), 0)}`)
      .join("; "),
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {specs.map((chart) => (
        <section key={chart.id} aria-labelledby={`sim-chart-${chart.id}`} className="min-w-0">
          <h3 id={`sim-chart-${chart.id}`} className="font-semibold">
            {t("sim.chart.heading", { title: chart.title, unit: chart.unit })}
          </h3>
          <Suspense fallback={<p className="text-content-muted">{t("sim.chart.loading")}</p>}>
            <EChartsLine
              spec={chart.spec}
              ariaLabel={t("sim.chart.alt", {
                title: chart.title,
                unit: chart.unit,
                latest: latest[chart.id] ?? "",
              })}
            />
          </Suspense>
          <p className="text-sm text-content-muted">
            {t("sim.chart.latest", { values: latest[chart.id] ?? "", unit: chart.unit })}
          </p>
        </section>
      ))}
    </div>
  );
}
