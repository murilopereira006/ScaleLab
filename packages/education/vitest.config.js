import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "education",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
