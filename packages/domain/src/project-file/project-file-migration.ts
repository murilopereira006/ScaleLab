import type { JsonObject } from "./json-object";

/** Upgrades a project file by exactly one schema version. */
export interface ProjectFileMigration {
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly migrate: (previous: JsonObject) => JsonObject;
}
