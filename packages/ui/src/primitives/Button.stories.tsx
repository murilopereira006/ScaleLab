import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button";

const meta = {
  title: "Primitives/Button",
  component: Button,
  args: { children: "Run simulation", variant: "primary", size: "md" },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Variants: Story = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--sl-space-3)" }}>
      <Button variant="primary" icon="play">
        Run simulation
      </Button>
      <Button variant="secondary" icon="plus">
        Add request class
      </Button>
      <Button variant="ghost" icon="arrange">
        Arrange
      </Button>
      <Button variant="danger">Take down</Button>
      <Button variant="primary" disabled>
        Run simulation
      </Button>
    </div>
  ),
};

export const IconOnly: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "var(--sl-space-2)" }}>
      <Button variant="ghost" icon="undo" iconOnly>
        Undo
      </Button>
      <Button variant="ghost" icon="redo" iconOnly>
        Redo
      </Button>
      <Button variant="ghost" icon="fit" iconOnly>
        Fit to screen
      </Button>
      <Button variant="secondary" icon="settings" iconOnly size="sm">
        Settings
      </Button>
    </div>
  ),
};

export const OnTheShell: Story = {
  render: () => (
    <div
      style={{
        display: "flex",
        gap: "var(--sl-space-2)",
        padding: "var(--sl-space-3)",
        background: "var(--sl-color-shell)",
      }}
    >
      <Button variant="shell" icon="help" iconOnly>
        Help
      </Button>
      <Button variant="shell" icon="settings" iconOnly>
        Settings
      </Button>
      <Button variant="shell" icon="chevron-down">
        Online store
      </Button>
    </div>
  ),
};
