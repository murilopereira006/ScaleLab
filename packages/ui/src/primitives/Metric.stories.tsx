import type { Meta, StoryObj } from "@storybook/react-vite";
import { Metric } from "./Metric";

function RunFigures() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--sl-space-8)" }}>
      <Metric label="Served" value="99.97" unit="%" state="good" note="Target 99.9%" isLead />
      <Metric label="Lost" value="312" unit="req" state="bad" note="Limit 280" />
      <Metric label="p95 latency" value="184" unit="ms" />
      <Metric label="Cost" value="41.20" unit="US$/day" />
    </div>
  );
}

const meta = {
  title: "Primitives/Metric",
  component: RunFigures,
} satisfies Meta<typeof RunFigures>;

export default meta;

export const RunHeader: StoryObj<typeof meta> = {};
