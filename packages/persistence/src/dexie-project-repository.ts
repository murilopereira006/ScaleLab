import {
  InfrastructureError,
  createValidationErrorFromZod,
  projectDraftSchema,
  type ProjectDraft,
  type ProjectRepository,
  type ValidationError,
} from "@scalelab/application";
import Dexie, { type DexieOptions, type EntityTable } from "dexie";

const DEFAULT_DATABASE_NAME = "scalelab";
const CURRENT_PROJECT_ID = "current";

interface StoredProject {
  readonly id: string;
  readonly savedAt: string;
  /** Plain JSON. Validated on every read: stored data is not trusted. */
  readonly draft: unknown;
}

interface RecoveredRecord {
  readonly id?: number;
  readonly recoveredAt: string;
  readonly reason: string;
  readonly record: unknown;
}

class ScaleLabDatabase extends Dexie {
  projects!: EntityTable<StoredProject, "id">;
  recovered!: EntityTable<RecoveredRecord, "id">;

  constructor(name: string, options?: DexieOptions) {
    super(name, options);
    // Schema changes must add a new version with an upgrade, never edit this one.
    this.version(1).stores({ projects: "id", recovered: "++id" });
  }
}

function wrapStorageFailure(operation: string, cause: unknown): InfrastructureError {
  return new InfrastructureError("STORAGE_FAILURE", `Could not ${operation} the project`, {
    cause,
  });
}

/** Stores the project being edited in IndexedDB. */
export class DexieProjectRepository implements ProjectRepository {
  private readonly database: ScaleLabDatabase;

  constructor(databaseName: string = DEFAULT_DATABASE_NAME, options?: DexieOptions) {
    this.database = new ScaleLabDatabase(databaseName, options);
  }

  async load(): Promise<ProjectDraft | null> {
    let stored: StoredProject | undefined;
    try {
      stored = await this.database.projects.get(CURRENT_PROJECT_ID);
    } catch (error) {
      throw wrapStorageFailure("read", error);
    }
    if (stored === undefined) {
      return null;
    }

    const parsed = projectDraftSchema.safeParse(stored.draft);
    if (parsed.success) {
      return parsed.data;
    }
    const validationError = createValidationErrorFromZod(
      "The saved project could not be read",
      parsed.error,
    );
    await this.keepUnreadableRecord(stored, validationError);
    throw validationError;
  }

  async save(draft: ProjectDraft): Promise<void> {
    try {
      await this.database.projects.put({
        id: CURRENT_PROJECT_ID,
        savedAt: new Date().toISOString(),
        draft,
      });
    } catch (error) {
      throw wrapStorageFailure("save", error);
    }
  }

  async clear(): Promise<void> {
    try {
      await this.database.projects.delete(CURRENT_PROJECT_ID);
    } catch (error) {
      throw wrapStorageFailure("delete", error);
    }
  }

  /** Lists records that could not be read, so they can be inspected or exported later. */
  async listRecoveredRecords(): Promise<readonly RecoveredRecord[]> {
    try {
      return await this.database.recovered.toArray();
    } catch (error) {
      throw wrapStorageFailure("read the recovered records of", error);
    }
  }

  private async keepUnreadableRecord(stored: StoredProject, error: ValidationError): Promise<void> {
    try {
      await this.database.transaction(
        "rw",
        this.database.recovered,
        this.database.projects,
        async () => {
          await this.database.recovered.add({
            recoveredAt: new Date().toISOString(),
            reason: error.message,
            record: stored,
          });
          // Removing the unreadable record lets the next autosave start from a clean state
          // without silently overwriting it, because a copy was kept above.
          await this.database.projects.delete(CURRENT_PROJECT_ID);
        },
      );
    } catch (backupError) {
      throw wrapStorageFailure("preserve the unreadable record of", backupError);
    }
  }
}
