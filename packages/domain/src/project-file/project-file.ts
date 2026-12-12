import { z } from "zod";
import { costSettingsSchema } from "../cost-settings";
import { layoutSchema } from "../layout";
import { scenarioSchema } from "../scenario";
import { sloSpecSchema } from "../slo";
import { MAX_SAVED_SCENARIOS, savedScenarioSchema } from "./saved-scenario";
import { createValidationErrorFromZod } from "./map-zod-issues";

/** Version of the exported file format. Bump it, and add a migration, when the schema changes. */
export const CURRENT_SCHEMA_VERSION = 4;

export const projectFileSchema = z
  .object({
    schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
    project: z
      .object({
        name: z.string().min(1),
        savedAt: z.iso.datetime(),
      })
      .readonly(),
    scenario: scenarioSchema,
    /** Canvas positions. Presentation only: it never affects a simulation. */
    layout: layoutSchema,
    /** Copies of the project kept to open or to compare. */
    scenarios: z.array(savedScenarioSchema).max(MAX_SAVED_SCENARIOS).readonly(),
    /** Objectives of the service, as specifications that a run is evaluated against. */
    slos: z.array(sloSpecSchema).readonly(),
    /** The price list and the assumptions of the cost estimate, or null for the defaults. */
    costSettings: costSettingsSchema.nullable(),
  })
  .readonly();
export type ProjectFile = z.infer<typeof projectFileSchema>;

/**
 * Turns untrusted data, such as an imported JSON file, into a typed project.
 *
 * @throws ValidationError listing every problem found.
 */
export function parseProjectFile(input: unknown): ProjectFile {
  const result = projectFileSchema.safeParse(input);
  if (!result.success) {
    throw createValidationErrorFromZod("The project file is not valid", result.error);
  }
  return result.data;
}
