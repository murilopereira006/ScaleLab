import { describe, expect, it } from "vitest";
import { ValidationError } from "../errors";
import { CURRENT_SCHEMA_VERSION, parseProjectFile } from "./project-file";

function createProjectFileInput(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    project: { name: "My first system", savedAt: "2026-12-10T22:00:00.000Z" },
    scenario: {
      architecture: {
        name: "Monolith",
        nodes: [{ id: "app", componentType: "application-server", name: "API", config: {} }],
        edges: [],
      },
      requestClasses: [
        {
          id: "read",
          name: "Read",
          clientTimeoutMs: 1000,
          steps: [{ nodeId: "app", cpuTimeMs: 5 }],
        },
      ],
      workload: {
        profile: { kind: "constant", requestsPerSecond: 100 },
        durationMs: 60_000,
        classMix: [{ requestClassId: "read", weight: 1 }],
        arrivalModel: "poisson",
      },
      seed: 7,
    },
    layout: { nodePositions: {} },
    ...overrides,
  };
}

describe("parseProjectFile", () => {
  it("parses a valid project file", () => {
    const projectFile = parseProjectFile(createProjectFileInput());

    expect(projectFile.project.name).toBe("My first system");
    expect(projectFile.scenario.seed).toBe(7);
  });

  it.each([null, undefined, 42, "text", []])("rejects %j as a project file", (input) => {
    expect(() => parseProjectFile(input)).toThrow(ValidationError);
  });

  it("rejects an unsupported schema version", () => {
    expect(() => parseProjectFile(createProjectFileInput({ schemaVersion: 99 }))).toThrow(
      ValidationError,
    );
  });

  it("rejects an invalid timestamp", () => {
    const input = createProjectFileInput({ project: { name: "x", savedAt: "yesterday" } });

    expect(() => parseProjectFile(input)).toThrow(ValidationError);
  });

  it("reports the location of each problem", () => {
    const input = createProjectFileInput({
      project: { name: "", savedAt: "2026-12-10T22:00:00Z" },
    });

    try {
      parseProjectFile(input);
      expect.unreachable("parseProjectFile should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const paths = (error as ValidationError).issues.map((issue) => issue.path.join("."));
      expect(paths).toContain("project.name");
    }
  });
});
