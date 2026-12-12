import type { ProjectRepository } from "@scalelab/application";

/**
 * The repository the app uses. IndexedDB and its library are loaded when the project is first
 * read, a moment after the editor is on screen, so that they are not part of what the page has to
 * download and run before it can show anything. Tests pass their own repository through `App`.
 */
function createLazyRepository(): ProjectRepository {
  let loaded: Promise<ProjectRepository> | null = null;
  const repository = (): Promise<ProjectRepository> => {
    loaded ??= import("@scalelab/persistence").then(
      ({ DexieProjectRepository }) => new DexieProjectRepository(),
    );
    return loaded;
  };
  return {
    load: async () => (await repository()).load(),
    save: async (draft) => {
      await (await repository()).save(draft);
    },
    clear: async () => {
      await (await repository()).clear();
    },
  };
}

export const defaultProjectRepository: ProjectRepository = createLazyRepository();
