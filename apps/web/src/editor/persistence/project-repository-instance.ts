import { DexieProjectRepository } from "@scalelab/persistence";

/** The repository the app uses. Tests pass their own through `App`. */
export const defaultProjectRepository = new DexieProjectRepository();
