import type { ProjectDraft } from "../project-draft";

/**
 * Port for storing the project being edited. The application depends on this contract only;
 * adapters (IndexedDB today) live in the persistence package.
 */
export interface ProjectRepository {
  /**
   * Returns the saved project, or null when none was saved yet.
   *
   * @throws ValidationError when the stored data is not a valid project. The adapter keeps a
   * copy of the unreadable record so the user's data is not lost.
   * @throws InfrastructureError when storage is unavailable.
   */
  load(): Promise<ProjectDraft | null>;

  /** @throws InfrastructureError when the project could not be written. */
  save(draft: ProjectDraft): Promise<void>;

  /** Removes the saved project. */
  clear(): Promise<void>;
}
