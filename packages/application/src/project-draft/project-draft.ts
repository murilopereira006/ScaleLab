import {
  architectureSchema,
  interventionSchema,
  layoutSchema,
  MAX_SEED,
  arrivalModelSchema,
  requestClassIdSchema,
  requestClassShareSchema,
  requestStepSchema,
  workloadProfileSchema,
} from "@scalelab/domain";
import { z } from "zod";

/** A request class being edited may have no steps yet; exporting still requires at least one. */
export const draftRequestClassSchema = z
  .object({
    id: requestClassIdSchema,
    name: z.string().min(1),
    steps: z.array(requestStepSchema).readonly(),
    clientTimeoutMs: z.number().positive(),
  })
  .readonly();

/**
 * A workload being edited. Rules that relate several fields (a spike ending before the
 * workload does, a non-empty class mix) are checked when the project is validated.
 */
export const draftWorkloadSchema = z
  .object({
    profile: workloadProfileSchema,
    durationMs: z.number().positive(),
    classMix: z.array(requestClassShareSchema).readonly(),
    arrivalModel: arrivalModelSchema,
  })
  .readonly();

/**
 * The project as it is edited. Unlike a `Scenario`, a draft may be incomplete: a new project
 * has no request class and no workload yet. Completeness is checked when the project is
 * exported or simulated.
 */
export const projectDraftSchema = z
  .object({
    name: z.string().min(1),
    architecture: architectureSchema,
    requestClasses: z.array(draftRequestClassSchema).readonly(),
    workload: draftWorkloadSchema.nullable(),
    seed: z.number().int().min(0).max(MAX_SEED),
    interventions: z.array(interventionSchema).readonly(),
    layout: layoutSchema,
  })
  .readonly();
export type ProjectDraft = z.infer<typeof projectDraftSchema>;

export const DEFAULT_PROJECT_NAME = "Untitled project";
const DEFAULT_SEED = 1;

export function createEmptyProjectDraft(name: string = DEFAULT_PROJECT_NAME): ProjectDraft {
  return projectDraftSchema.parse({
    name,
    architecture: { name, nodes: [], edges: [], systems: [] },
    requestClasses: [],
    workload: null,
    seed: DEFAULT_SEED,
    interventions: [],
    layout: { nodePositions: {} },
  });
}
