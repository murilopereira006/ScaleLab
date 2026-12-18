import type { Meta, StoryObj } from "@storybook/react-vite";

const SEMANTIC_COLOR_TOKENS = [
  "--sl-color-surface",
  "--sl-color-surface-sunken",
  "--sl-color-surface-raised",
  "--sl-color-border",
  "--sl-color-text",
  "--sl-color-text-muted",
  "--sl-color-accent",
  "--sl-color-accent-strong",
  "--sl-color-on-accent",
  "--sl-color-success",
  "--sl-color-warning",
  "--sl-color-danger",
  "--sl-color-focus-ring",
  "--sl-color-shell",
  "--sl-color-on-shell",
  "--sl-color-shell-accent",
  "--sl-color-load-ok",
  "--sl-color-load-busy",
  "--sl-color-load-hot",
  "--sl-color-load-down",
] as const;

function ColorTokenSwatches() {
  return (
    <ul
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(12rem, 1fr))",
        gap: "var(--sl-space-3)",
        margin: 0,
        padding: 0,
        listStyle: "none",
        fontFamily: "var(--sl-font-family-sans)",
        color: "var(--sl-color-text)",
      }}
    >
      {SEMANTIC_COLOR_TOKENS.map((tokenName) => (
        <li
          key={tokenName}
          style={{
            border: "var(--sl-border-width) solid var(--sl-color-border)",
            borderRadius: "var(--sl-radius-md)",
            overflow: "hidden",
            background: "var(--sl-color-surface)",
          }}
        >
          <div style={{ height: "3rem", background: `var(${tokenName})` }} aria-hidden="true" />
          <code style={{ display: "block", padding: "var(--sl-space-2)", fontSize: "0.75rem" }}>
            {tokenName}
          </code>
        </li>
      ))}
    </ul>
  );
}

const meta = {
  title: "Foundations/Color tokens",
  component: ColorTokenSwatches,
  parameters: {
    docs: {
      description: {
        component:
          "Semantic color tokens defined in `tokens.css`. Use the toolbar to switch between the light and dark themes.",
      },
    },
  },
} satisfies Meta<typeof ColorTokenSwatches>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SemanticColors: Story = {};
