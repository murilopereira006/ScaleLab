import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "persistence",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
