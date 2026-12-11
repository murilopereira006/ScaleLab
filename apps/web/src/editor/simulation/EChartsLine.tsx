import { LineChart } from "echarts/charts";
import { GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { buildLineOption, type LineChartSpec } from "./chart-option";

echarts.use([LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

/** Grid lines: a gray that reads on a light and on a dark background. */
const GRID_COLOR = "rgba(128, 128, 128, 0.35)";

interface EChartsLineProps {
  readonly spec: Omit<LineChartSpec, "textColor" | "gridColor">;
  /** What the chart shows, in words, for screen readers. */
  readonly ariaLabel: string;
}

/**
 * A line chart drawn by ECharts. It is a separate module so that the library loads only when a
 * simulation is shown (the dashboard imports it lazily).
 */
export default function EChartsLine({ spec, ariaLabel }: EChartsLineProps) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const element = container.current;
    if (element === null) {
      return undefined;
    }
    const instance = echarts.init(element, undefined, { renderer: "canvas" });
    chart.current = instance;
    const observer = new ResizeObserver(() => {
      instance.resize();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const element = container.current;
    if (element === null || chart.current === null) {
      return;
    }
    const color = getComputedStyle(element).color;
    chart.current.setOption(buildLineOption({ ...spec, textColor: color, gridColor: GRID_COLOR }), {
      notMerge: true,
    });
  }, [spec]);

  return (
    <div ref={container} role="img" aria-label={ariaLabel} className="h-56 w-full text-content" />
  );
}
