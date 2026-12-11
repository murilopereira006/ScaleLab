import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "component-catalog",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
