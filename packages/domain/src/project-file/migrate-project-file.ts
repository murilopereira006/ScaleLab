import { ValidationError } from "../errors";
import { CURRENT_SCHEMA_VERSION, parseProjectFile, type ProjectFile } from "./project-file";

type JsonObject = Readonly<Record<string, unknown>>;

/** Upgrades a project file by exactly one schema version. */
export interface ProjectFileMigration {
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly migrate: (previous: JsonObject) => JsonObject;
}

/**
 * Migrations from every older version to the current one, in any order.
 * Empty while version 1 is the only released format. Each future schema change adds an entry.
 */
export const PROJECT_FILE_MIGRATIONS: readonly ProjectFileMigration[] = [];

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createVersionError(message: string): ValidationError {
  return new ValidationError(message, [
    { code: "UNSUPPORTED_SCHEMA_VERSION", message, path: ["schemaVersion"] },
  ]);
}

function readVersionedObject(input: unknown): { object: JsonObject; version: number } {
  if (!isJsonObject(input)) {
    throw createVersionError("The project file must be a JSON object");
  }
  const { schemaVersion } = input;
  if (typeof schemaVersion !== "number" || !Number.isInteger(schemaVersion) || schemaVersion < 0) {
    throw createVersionError("The project file has no valid schemaVersion");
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
    );
  }

  let current = object;
  while (currentVersion < CURRENT_SCHEMA_VERSION) {
    const migration = migrations.find((candidate) => candidate.fromVersion === currentVersion);
    if (migration === undefined) {
      throw createVersionError(`No migration is available from schema version ${currentVersion}`);
    }
    current = { ...migration.migrate(current), schemaVersion: migration.toVersion };
    currentVersion = migration.toVersion;
  }

  return parseProjectFile(current);
}
