import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "hybrid-engine",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
