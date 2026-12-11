export {
  CURRENT_SCHEMA_VERSION,
  parseProjectFile,
  projectFileSchema,
  type ProjectFile,
} from "./project-file";
export { createValidationErrorFromZod } from "./map-zod-issues";
export {
  PROJECT_FILE_MIGRATIONS,
  migrateProjectFile,
  type ProjectFileMigration,
} from "./migrate-project-file";
