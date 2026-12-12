import { z } from "zod";
import { projectDraftSchema, type ProjectDraft } from "../project-draft";

/** Languages the text of a template is written in. The interface uses the same two. */
export const TEMPLATE_LOCALES = ["en", "pt-BR"] as const;
export type TemplateLocale = (typeof TEMPLATE_LOCALES)[number];

/** A text written in every language of the interface: a template has no translation to look up. */
export const localizedTextSchema = z
  .object({
    en: z.string().min(1),
    "pt-BR": z.string().min(1),
  })
  .readonly();
export type LocalizedText = z.infer<typeof localizedTextSchema>;

/**
 * A starting point for a project: a complete architecture with its request classes and workload,
 * and the words that say what it teaches. Templates are versioned: a change to the architecture
 * of a template is a new version, and the old one stays readable.
 */
export const architectureTemplateSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/, "Use lowercase words joined by hyphens"),
    version: z.number().int().positive(),
    title: localizedTextSchema,
    summary: localizedTextSchema,
    /** What the learner is meant to see in it, one idea per line. */
    learningGoals: z.array(localizedTextSchema).readonly(),
    draft: projectDraftSchema,
  })
  .readonly();
export type ArchitectureTemplate = z.infer<typeof architectureTemplateSchema>;

/** Template as written by whoever defines it: the draft may omit what a draft defaults. */
export type ArchitectureTemplateInput = z.input<typeof architectureTemplateSchema>;

/** Checks and freezes the definition of a template. Throws when it is not valid. */
export function defineArchitectureTemplate(input: ArchitectureTemplateInput): ArchitectureTemplate {
  return architectureTemplateSchema.parse(input);
}

/**
 * The project a template starts. It is a copy named in the language asked for, with no scenarios,
 * objectives or cost settings of its own: the learner's project begins as a plain draft.
 */
export function instantiateTemplate(
  template: ArchitectureTemplate,
  locale: TemplateLocale,
): ProjectDraft {
  const name = template.title[locale];
  return {
    ...template.draft,
    name,
    architecture: { ...template.draft.architecture, name },
    scenarios: [],
    slos: [],
    costSettings: null,
  };
}
