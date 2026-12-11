import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "model-validation",
    environment: "node",
    include: ["*.test.ts"],
    // The comparison simulates tens of thousands of requests with several seeds.
    testTimeout: 120_000,
  },
});
