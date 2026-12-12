import {
  MAX_SAVED_SCENARIOS,
  MAX_SEED,
  architectureSchema,
  costSettingsSchema,
  draftRequestClassSchema,
  draftWorkloadSchema,
  interventionSchema,
  layoutSchema,
  savedScenarioSchema,
  sloSpecSchema,
} from "@scalelab/domain";
import { z } from "zod";

export { draftRequestClassSchema, draftWorkloadSchema };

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
    /** Copies of the project kept to open or to compare. A project saved before they existed has none. */
    scenarios: z.array(savedScenarioSchema).max(MAX_SAVED_SCENARIOS).readonly().default([]),
    /** Objectives of the service that runs are evaluated against. */
    slos: z.array(sloSpecSchema).readonly().default([]),
    /** The price list and assumptions of the cost estimate; null means the defaults. */
    costSettings: costSettingsSchema.nullable().default(null),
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
    scenarios: [],
    slos: [],
    costSettings: null,
  });
}
