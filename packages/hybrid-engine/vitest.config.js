import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "hybrid-engine",
    environment: "node",
    include: ["src/**/*.test.ts"],
    // The accuracy tests run whole simulations of both kinds.
    testTimeout: 180_000,
  },
});
