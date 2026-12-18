import type { Meta, StoryObj } from "@storybook/react-vite";
import type { LoadTone } from "./load-tone";
import { LoadMeter } from "./LoadMeter";
import { StatusBadge } from "./StatusBadge";

const STATES: readonly { tone: LoadTone; label: string; value: number }[] = [
  { tone: "idle", label: "Idle", value: 0 },
  { tone: "ok", label: "Normal", value: 0.42 },
  { tone: "high", label: "High", value: 0.81 },
  { tone: "saturated", label: "Saturated", value: 1.2 },
  { tone: "down", label: "Down", value: 0 },
];

function LoadStates() {
  return (
    <ul
      style={{
        display: "grid",
        gap: "var(--sl-space-3)",
        width: "16rem",
        margin: 0,
        padding: 0,
        listStyle: "none",
      }}
    >
      {STATES.map((state) => (
        <li key={state.tone} style={{ display: "grid", gap: "var(--sl-space-2)" }}>
          <StatusBadge tone={state.tone} label={state.label} />
          <LoadMeter value={state.value} tone={state.tone} label={`CPU ${state.label}`} />
        </li>
      ))}
    </ul>
  );
}

const meta = {
  title: "Primitives/Load states",
  component: LoadStates,
} satisfies Meta<typeof LoadStates>;

export default meta;

export const AllStates: StoryObj<typeof meta> = {};
