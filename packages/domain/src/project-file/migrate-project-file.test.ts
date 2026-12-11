import { describe, expect, it } from "vitest";
import { ValidationError } from "../errors";
import legacyProject from "./fixtures/legacy-v0-project.json";
import { migrateProjectFile, type ProjectFileMigration } from "./migrate-project-file";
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
    const projectFile = migrateProjectFile(legacyProject, [migrateLegacyVersionZero]);

    expect(projectFile.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(projectFile.project.name).toBe("Legacy blog");
    expect(projectFile.scenario.workload.durationMs).toBe(30_000);
  });

  it("does not mutate the original input", () => {
    const snapshot: unknown = JSON.parse(JSON.stringify(legacyProject));

    migrateProjectFile(legacyProject, [migrateLegacyVersionZero]);

    expect(legacyProject).toEqual(snapshot);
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
