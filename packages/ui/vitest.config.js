import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "ui",
    environment: "node",
    css: { include: [/.+/] },
    include: ["src/**/*.test.ts"],
  },
});
