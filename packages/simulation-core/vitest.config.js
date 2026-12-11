import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "simulation-core",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
