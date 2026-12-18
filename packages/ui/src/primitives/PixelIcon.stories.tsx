import type { Meta, StoryObj } from "@storybook/react-vite";
import { PIXEL_ICONS, type PixelIconName } from "../icons/pixel-icons";
import { PixelIcon } from "./PixelIcon";

const NAMES = Object.keys(PIXEL_ICONS) as PixelIconName[];

function IconSet({ size }: { readonly size: number }) {
  return (
    <ul
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(8rem, 1fr))",
        gap: "var(--sl-space-4)",
        margin: 0,
        padding: 0,
        listStyle: "none",
        color: "var(--sl-color-text)",
      }}
    >
      {NAMES.map((name) => (
        <li key={name} style={{ display: "grid", gap: "var(--sl-space-2)", justifyItems: "start" }}>
          <PixelIcon name={name} size={size} />
          <code style={{ fontFamily: "var(--sl-font-family-label)", fontSize: "0.6875rem" }}>
            {name}
          </code>
        </li>
      ))}
    </ul>
  );
}

const meta = {
  title: "Foundations/Pixel icons",
  component: IconSet,
  args: { size: 24 },
} satisfies Meta<typeof IconSet>;

export default meta;

export const AllIcons: StoryObj<typeof meta> = {};

export const Large: StoryObj<typeof meta> = { args: { size: 48 } };
