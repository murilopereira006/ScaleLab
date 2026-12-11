import { describe, expect, it } from "vitest";
import { ValidationError } from "../errors";
import legacyProject from "./fixtures/legacy-v0-project.json";
import versionOneProject from "./fixtures/v1-project.json";
import { PROJECT_FILE_MIGRATIONS, migrateProjectFile } from "./migrate-project-file";
import type { ProjectFileMigration } from "./project-file-migration";
import { CURRENT_SCHEMA_VERSION } from "./project-file";

/**
 * Test-only migration. Version 1 is the first released format, so this fixture models a
 * hypothetical older layout to exercise the pipeline itself.
 */
const migrateLegacyVersionZero: ProjectFileMigration = {
  fromVersion: 0,
  toVersion: 1,
  migrate: (previous) => {
    const { name, savedAt, architecture, requestClasses, workload, seed } = previous;
    return {
      project: { name, savedAt },
      scenario: { architecture, requestClasses, workload, seed },
    };
  },
};

describe("migrateProjectFile", () => {
  it("upgrades an old file to the current schema through the registered migration", () => {
    const projectFile = migrateProjectFile(legacyProject, [
      migrateLegacyVersionZero,
      ...PROJECT_FILE_MIGRATIONS,
    ]);

    expect(projectFile.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(projectFile.project.name).toBe("Legacy blog");
    expect(projectFile.scenario.workload.durationMs).toBe(30_000);
  });

  it("does not mutate the original input", () => {
    const snapshot: unknown = JSON.parse(JSON.stringify(legacyProject));

    migrateProjectFile(legacyProject, [migrateLegacyVersionZero, ...PROJECT_FILE_MIGRATIONS]);

    expect(legacyProject).toEqual(snapshot);
  });

  it("upgrades a version 1 file by adding default edge connections and an empty layout", () => {
    const projectFile = migrateProjectFile(versionOneProject);

    expect(projectFile.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(projectFile.layout).toEqual({ nodePositions: {} });
    expect(projectFile.scenario.architecture.edges[0]?.connection).toEqual({
      protocol: "http",
      latencyMs: 1,
      timeoutMs: null,
      maxRetries: 0,
      retryBackoff: "none",
      retryBackoffBaseMs: 0,
      retryJitterRatio: 0,
      propagateDeadline: false,
    });
  });

  it("keeps settings that a version 1 edge already had", () => {
    const withConnection = {
      ...versionOneProject,
      scenario: {
        ...versionOneProject.scenario,
        architecture: {
          ...versionOneProject.scenario.architecture,
          edges: [
            {
              ...versionOneProject.scenario.architecture.edges[0],
              connection: { protocol: "grpc" },
            },
          ],
        },
      },
    };

    const migrated = PROJECT_FILE_MIGRATIONS[0]?.migrate(withConnection);

    expect(JSON.stringify(migrated)).toContain('"protocol":"grpc"');
  });

  it("fails when no migration exists for the file version", () => {
    expect(() => migrateProjectFile(legacyProject, [])).toThrow(/No migration is available/);
  });

  it("rejects files from a newer app version", () => {
    expect(() => migrateProjectFile({ schemaVersion: CURRENT_SCHEMA_VERSION + 1 })).toThrow(
      /newer than the supported version/,
    );
  });

  it.each([null, "text", [], {}, { schemaVersion: "1" }, { schemaVersion: -1 }])(
    "rejects %j before attempting any migration",
    (input) => {
      expect(() => migrateProjectFile(input)).toThrow(ValidationError);
    },
  );
});
