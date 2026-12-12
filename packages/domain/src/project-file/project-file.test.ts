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

  it("keeps an add-cache intervention through a write and a read, with no change of version", () => {
    const input = createProjectFileInput();
    const withCache = {
      ...input,
      scenario: {
        ...input.scenario,
        architecture: {
          ...input.scenario.architecture,
          nodes: [
            ...input.scenario.architecture.nodes,
            { id: "db", componentType: "sql-database", name: "DB", config: {} },
          ],
        },
        interventions: [
          {
            id: "cache-in",
            atVirtualTimeMs: 5000,
            action: {
              kind: "add-cache",
              nodeId: "cache",
              name: "Cache",
              afterNodeId: "app",
              beforeNodeId: "db",
              cpuTimeMs: 0.1,
              keyspaceSize: 1000,
              zipfExponent: 1,
              itemSizeBytes: 1000,
              memoryBytes: 100_000,
              ttlMs: null,
            },
          },
        ],
      },
    };

    const read = parseProjectFile(JSON.parse(JSON.stringify(parseProjectFile(withCache))));

    expect(read.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(read.scenario.interventions[0]?.action).toMatchObject({
      kind: "add-cache",
      nodeId: "cache",
      beforeNodeId: "db",
    });
  });

  it("still reads a file with the older interventions and none of the new one", () => {
    const input = createProjectFileInput();
    const file = parseProjectFile({
      ...input,
      scenario: {
        ...input.scenario,
        interventions: [
          { id: "f", atVirtualTimeMs: 10, action: { kind: "fail-node", nodeId: "app" } },
          {
            id: "s",
            atVirtualTimeMs: 20,
            action: { kind: "scale-node-replicas", nodeId: "app", replicas: 3 },
          },
        ],
      },
    });
    expect(file.scenario.interventions.map((entry) => entry.action.kind)).toEqual([
      "fail-node",
      "scale-node-replicas",
    ]);
  });
});
