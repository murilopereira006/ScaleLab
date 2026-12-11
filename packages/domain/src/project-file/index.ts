export {
  CURRENT_SCHEMA_VERSION,
  parseProjectFile,
  projectFileSchema,
  type ProjectFile,
} from "./project-file";
export { createValidationErrorFromZod } from "./map-zod-issues";
export { PROJECT_FILE_MIGRATIONS, migrateProjectFile } from "./migrate-project-file";
export type { ProjectFileMigration } from "./project-file-migration";
