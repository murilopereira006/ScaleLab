import type { JsonObject } from "../json-object";
import type { ProjectFileMigration } from "../project-file-migration";

/**
 * Version 4 keeps with the project what used to live only in the browser or in the code: the
 * scenarios saved as copies, the service level objectives and the settings of the cost estimate.
 * A file from version 3 has none of them, and gets them empty (no scenarios, no objectives, and no
 * settings, which means the defaults), so it behaves exactly as before. Nothing else changes.
 */
export const migrateVersion3To4: ProjectFileMigration = {
  fromVersion: 3,
  toVersion: 4,
  migrate: (previous: JsonObject): JsonObject => ({
    ...previous,
    scenarios: [],
    slos: [],
    costSettings: null,
  }),
};
