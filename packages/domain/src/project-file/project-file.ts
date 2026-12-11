import { z } from "zod";
import { layoutSchema } from "../layout";
import { scenarioSchema } from "../scenario";
import { createValidationErrorFromZod } from "./map-zod-issues";

/** Version of the exported file format. Bump it, and add a migration, when the schema changes. */
export const CURRENT_SCHEMA_VERSION = 3;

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
