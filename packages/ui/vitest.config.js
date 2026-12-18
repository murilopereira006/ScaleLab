import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "ui",
    environment: "node",
    css: { include: [/.+/] },
    // Tests of components declare the jsdom environment in their own file.
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
