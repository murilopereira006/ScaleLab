import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "des-engine",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
