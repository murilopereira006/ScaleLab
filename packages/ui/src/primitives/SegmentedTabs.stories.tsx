import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { SegmentedTabs } from "./SegmentedTabs";

type Mode = "build" | "simulate" | "challenge";

function ModeSwitch() {
  const [mode, setMode] = useState<Mode>("build");
  return (
    <div style={{ padding: "var(--sl-space-3)", background: "var(--sl-color-shell)" }}>
      <SegmentedTabs<Mode>
        tabs={[
          { id: "build", label: "Build", icon: "edit" },
          { id: "simulate", label: "Simulate", icon: "play" },
          { id: "challenge", label: "Challenges", icon: "check" },
        ]}
        selectedId={mode}
        onSelect={setMode}
        label="Mode"
        idPrefix="story-mode"
        controlsId="story-workspace"
      />
    </div>
  );
}

const meta = {
  title: "Primitives/SegmentedTabs",
  component: ModeSwitch,
} satisfies Meta<typeof ModeSwitch>;

export default meta;

export const OnTheShell: StoryObj<typeof meta> = {};
