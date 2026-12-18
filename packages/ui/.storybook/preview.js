import "../src/tokens.css";
import "../src/fonts.css";

/** @type {import("@storybook/react-vite").Preview} */
const preview = {
  globalTypes: {
    theme: {
      description: "Color theme",
      toolbar: {
        title: "Theme",
        icon: "circlehollow",
        items: ["light", "dark"],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "light" },
  decorators: [
    (story, context) => {
      document.documentElement.dataset.theme = context.globals.theme;
      Object.assign(document.body.style, {
        background: "var(--sl-color-surface)",
        color: "var(--sl-color-text)",
        fontFamily: "var(--sl-font-family-sans)",
      });
      return story();
    },
  ],
  parameters: { layout: "padded" },
};

export default preview;
