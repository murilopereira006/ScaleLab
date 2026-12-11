import {
  createAddNodeCommand,
  createEmptyProjectDraft,
  componentTypeIdSchema,
  portIdSchema,
  defineNodeDefinition,
  ValidationError,
} from "@scalelab/application";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { DexieProjectRepository } from "./dexie-project-repository";

let counter = 0;
function createRepository(factory = new IDBFactory()): DexieProjectRepository {
  counter += 1;
  return new DexieProjectRepository(`test-${counter}`, { indexedDB: factory, IDBKeyRange });
}

describe("DexieProjectRepository", () => {
  let repository: DexieProjectRepository;
  beforeEach(() => {
    repository = createRepository();
  });

  it("returns null when nothing was saved", async () => {
    expect(await repository.load()).toBeNull();
  });

  it("round-trips a project without loss", async () => {
    const draft = createEmptyProjectDraft("My project");

    await repository.save(draft);

    expect(await repository.load()).toEqual(draft);
  });

  it("keeps only the latest save", async () => {
    await repository.save(createEmptyProjectDraft("First"));
    await repository.save(createEmptyProjectDraft("Second"));

    expect((await repository.load())?.name).toBe("Second");
  });

  it("clears the saved project", async () => {
    await repository.save(createEmptyProjectDraft());

    await repository.clear();

    expect(await repository.load()).toBeNull();
  });

  it("round-trips nodes, positions and edges", async () => {
    const definition = defineNodeDefinition({
      type: componentTypeIdSchema.parse("cache"),
      displayName: "Cache",
      description: "Cache",
      category: "storage",
      ports: [
        { id: portIdSchema.parse("lookups"), name: "Lookups", direction: "input", kind: "cache" },
      ],
      configSchema: z.object({}),
      defaultConfig: {},
      isSimulatable: false,
    });
    const draft = createAddNodeCommand({ definition, position: { x: 12, y: 34 } }).apply(
      createEmptyProjectDraft(),
    );

    await repository.save(draft);

    expect(await repository.load()).toEqual(draft);
  });

  it("reports an unreadable record and keeps a copy of it instead of losing it", async () => {
    const factory = new IDBFactory();
    const repo = createRepository(factory);
    await repo.save(createEmptyProjectDraft());
    // Corrupt the stored record through a second connection to the same database.
    const { default: Dexie } = await import("dexie");
    const raw = new Dexie(`test-${counter}`, { indexedDB: factory, IDBKeyRange });
    raw.version(1).stores({ projects: "id", recovered: "++id" });
    await raw.table("projects").put({ id: "current", savedAt: "x", draft: { name: 42 } });
    raw.close();

    await expect(repo.load()).rejects.toBeInstanceOf(ValidationError);

    const recovered = await repo.listRecoveredRecords();
    expect(recovered).toHaveLength(1);
    expect(JSON.stringify(recovered[0]?.record)).toContain('"name":42');
    expect(await repo.load()).toBeNull();
  });
});
