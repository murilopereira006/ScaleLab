import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "cost-estimator",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
