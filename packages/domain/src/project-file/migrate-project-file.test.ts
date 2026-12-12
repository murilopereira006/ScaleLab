import { describe, expect, it } from "vitest";
import { ValidationError } from "../errors";
import legacyProject from "./fixtures/legacy-v0-project.json";
import versionOneProject from "./fixtures/v1-project.json";
import versionThreeProject from "./fixtures/v3-project.json";
import versionTwoProject from "./fixtures/v2-project.json";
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
      replicaWeights: [],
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

describe("migration from version 2 to 3", () => {
  const upgraded = migrateProjectFile(versionTwoProject);
  const [first, second] = upgraded.scenario.architecture.edges;
  const balancer = upgraded.scenario.architecture.nodes.find((node) => node.id === "lb");

  it("writes explicit equal weights on every connection and keeps the rest of it", () => {
    expect(upgraded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(first?.connection.replicaWeights).toEqual([]);
    expect(second?.connection.replicaWeights).toEqual([]);
    expect(first?.connection).toMatchObject({
      latencyMs: 2,
      timeoutMs: 500,
      maxRetries: 1,
      retryBackoff: "fixed",
      propagateDeadline: true,
    });
  });

  it("writes the explicit defaults of the health check on load balancers, which is off", () => {
    expect(balancer?.config).toEqual({
      strategy: "weighted",
      healthCheckEnabled: false,
      healthCheckDetectionMs: 3000,
      healthCheckRecoveryMs: 3000,
    });
  });

  it("leaves the other components alone", () => {
    const api = upgraded.scenario.architecture.nodes.find((node) => node.id === "api");

    expect(api?.config).toEqual({});
  });

  it("keeps settings that are already there", () => {
    const withSettings = {
      ...versionTwoProject,
      scenario: {
        ...versionTwoProject.scenario,
        architecture: {
          ...versionTwoProject.scenario.architecture,
          nodes: versionTwoProject.scenario.architecture.nodes.map((node) =>
            node.id === "lb"
              ? {
                  ...node,
                  config: { ...node.config, healthCheckEnabled: true, healthCheckDetectionMs: 100 },
                }
              : node,
          ),
        },
      },
    };

    const result = migrateProjectFile(withSettings);

    expect(
      result.scenario.architecture.nodes.find((node) => node.id === "lb")?.config,
    ).toMatchObject({
      healthCheckEnabled: true,
      healthCheckDetectionMs: 100,
      healthCheckRecoveryMs: 3000,
    });
  });

  it("does not change the file it was given", () => {
    const snapshot: unknown = JSON.parse(JSON.stringify(versionTwoProject));

    migrateProjectFile(versionTwoProject);

    expect(versionTwoProject).toEqual(snapshot);
  });

  it("takes a version 1 file through both steps and loses nothing on the way", () => {
    const fromOne = migrateProjectFile(versionOneProject);

    expect(fromOne.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(fromOne.scenario.architecture.edges[0]?.connection.replicaWeights).toEqual([]);
    expect(fromOne.scenario.architecture.nodes.map((node) => node.name)).toEqual([
      "Clients",
      "API",
    ]);
  });

  it("round-trips: what is saved and read again is the same file", () => {
    const reread = migrateProjectFile(JSON.parse(JSON.stringify(upgraded)));

    expect(reread).toEqual(upgraded);
  });
});

describe("migration from version 3 to 4", () => {
  const upgraded = migrateProjectFile(versionThreeProject);

  it("gives the file what version 4 keeps, empty, and keeps everything else as it was", () => {
    expect(upgraded.schemaVersion).toBe(4);
    expect(upgraded.scenarios).toEqual([]);
    expect(upgraded.slos).toEqual([]);
    expect(upgraded.costSettings).toBeNull();
    expect(upgraded.project.name).toBe("Version three project");
    expect(upgraded.scenario).toEqual(migrateProjectFile(versionTwoProject).scenario);
    expect(upgraded.layout).toEqual(versionThreeProject.layout);
  });

  it("does not change the file it was given", () => {
    const snapshot: unknown = JSON.parse(JSON.stringify(versionThreeProject));
    migrateProjectFile(versionThreeProject);
    expect(versionThreeProject).toEqual(snapshot);
  });

  it("takes files of every older version to the current one without losing what they had", () => {
    for (const file of [versionOneProject, versionTwoProject, versionThreeProject]) {
      const result = migrateProjectFile(file);
      expect(result.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(result.scenario.architecture.nodes.length).toBeGreaterThan(0);
    }
  });

  it("is the same file once written and read back", () => {
    const again = migrateProjectFile(JSON.parse(JSON.stringify(upgraded)));
    expect(again).toEqual(upgraded);
  });
});
