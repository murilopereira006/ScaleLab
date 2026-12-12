import { ValidationError } from "../errors";
import { isJsonObject, type JsonObject } from "./json-object";
import { migrateVersion1To2 } from "./migrations/version-1-to-2";
import { migrateVersion2To3 } from "./migrations/version-2-to-3";
import { migrateVersion3To4 } from "./migrations/version-3-to-4";
import type { ProjectFileMigration } from "./project-file-migration";
import { CURRENT_SCHEMA_VERSION, parseProjectFile, type ProjectFile } from "./project-file";

/**
 * Migrations from every older version to the current one, in any order.
 * Each schema change adds an entry here.
 */
export const PROJECT_FILE_MIGRATIONS: readonly ProjectFileMigration[] = [
  migrateVersion1To2,
  migrateVersion2To3,
  migrateVersion3To4,
];

function createVersionError(
  message: string,
  params: Readonly<Record<string, string | number>>,
): ValidationError {
  return new ValidationError(message, [
    { code: "UNSUPPORTED_SCHEMA_VERSION", message, path: ["schemaVersion"], params },
  ]);
}

function readVersionedObject(input: unknown): { object: JsonObject; version: number } {
  if (!isJsonObject(input)) {
    throw createVersionError("The project file must be a JSON object", { reason: "not-an-object" });
  }
  const { schemaVersion } = input;
  if (typeof schemaVersion !== "number" || !Number.isInteger(schemaVersion) || schemaVersion < 0) {
    throw createVersionError("The project file has no valid schemaVersion", { reason: "invalid" });
  }
  return { object: input, version: schemaVersion };
}

/**
 * Upgrades a project file from any known older version and validates the result.
 *
 * @throws ValidationError when the version is unknown, newer than this app, or cannot be upgraded.
 */
export function migrateProjectFile(
  input: unknown,
  migrations: readonly ProjectFileMigration[] = PROJECT_FILE_MIGRATIONS,
): ProjectFile {
  const { object, version } = readVersionedObject(input);
  let currentVersion = version;
  if (currentVersion > CURRENT_SCHEMA_VERSION) {
    throw createVersionError(
      `The project file uses schema version ${currentVersion}, newer than the supported version ${CURRENT_SCHEMA_VERSION}`,
      { reason: "newer", fileVersion: currentVersion, supportedVersion: CURRENT_SCHEMA_VERSION },
    );
  }

  let current = object;
  while (currentVersion < CURRENT_SCHEMA_VERSION) {
    const migration = migrations.find((candidate) => candidate.fromVersion === currentVersion);
    if (migration === undefined) {
      throw createVersionError(`No migration is available from schema version ${currentVersion}`, {
        reason: "no-migration",
        fileVersion: currentVersion,
      });
    }
    current = { ...migration.migrate(current), schemaVersion: migration.toVersion };
    currentVersion = migration.toVersion;
  }

  return parseProjectFile(current);
}
