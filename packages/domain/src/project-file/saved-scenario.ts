import { z } from "zod";
import { architectureSchema } from "../architecture";
import { layoutSchema } from "../layout";
import {
  MAX_SEED,
  draftRequestClassSchema,
  draftWorkloadSchema,
  interventionSchema,
} from "../scenario";

/**
 * A project as a copy keeps it: everything that is edited, and none of what the project keeps
 * about copies. It may be incomplete, like the project it was copied from, and is checked again
 * when it is opened or run.
 */
export const projectSnapshotSchema = z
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
export type ProjectSnapshot = z.infer<typeof projectSnapshotSchema>;

/** A copy of the project kept under a name, to open or to compare with the project. */
export const savedScenarioSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    project: projectSnapshotSchema,
  })
  .readonly();
export type SavedScenario = z.infer<typeof savedScenarioSchema>;

/** Scenarios a project keeps at most: a file with more is refused, so that it stays a file. */
export const MAX_SAVED_SCENARIOS = 20;
