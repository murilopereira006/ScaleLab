import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "advisor",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
