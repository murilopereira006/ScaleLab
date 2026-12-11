import type { EChartsCoreOption } from "echarts/core";

export interface ChartLine {
  readonly name: string;
  readonly values: readonly (number | null)[];
}

export interface LineChartSpec {
  readonly timesSec: readonly number[];
  readonly lines: readonly ChartLine[];
  /** Name of the vertical axis, with its unit. */
  readonly valueAxisName: string;
  readonly timeAxisName: string;
  /** The axis is fixed at 0–100 (a percentage). */
  readonly percent: boolean;
  readonly textColor: string;
  readonly gridColor: string;
}

/** Line styles that tell lines apart without relying on color alone. */
const DASHES: readonly (number[] | "solid")[] = ["solid", [6, 4], [2, 3], [10, 3, 2, 3], [1, 6]];
const SYMBOLS = ["circle", "rect", "triangle", "diamond", "roundRect"] as const;

/** The ECharts option of one chart. Animation is off: the data changes every step. */
export function buildLineOption(spec: LineChartSpec): EChartsCoreOption {
  return {
    animation: false,
    textStyle: { color: spec.textColor },
    grid: { left: 56, right: 16, top: 36, bottom: 40 },
    legend: { top: 0, textStyle: { color: spec.textColor } },
    tooltip: { trigger: "axis" },
    xAxis: {
      type: "category",
      name: spec.timeAxisName,
      nameLocation: "middle",
      nameGap: 26,
      data: spec.timesSec.map((time) => Number(time.toFixed(2))),
      axisLine: { lineStyle: { color: spec.gridColor } },
    },
    yAxis: {
      type: "value",
      name: spec.valueAxisName,
      min: 0,
      ...(spec.percent ? { max: 100 } : {}),
      splitLine: { lineStyle: { color: spec.gridColor } },
    },
    series: spec.lines.map((line, index) => ({
      name: line.name,
      type: "line",
      showSymbol: spec.timesSec.length <= 60,
      symbol: SYMBOLS[index % SYMBOLS.length],
      symbolSize: 6,
      lineStyle: { width: 2, type: DASHES[index % DASHES.length] },
      data: [...line.values],
    })),
  };
}
