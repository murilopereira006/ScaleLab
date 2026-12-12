import {
  costSettingsSchema,
  localizedTextSchema,
  projectDraftSchema,
  sloSpecSchema,
  type ProjectDraft,
  type TemplateLocale,
} from "@scalelab/application";
import { z } from "zod";

/** The most the architecture may cost over a period, in one currency. */
export const budgetSchema = z
  .object({
    limit: z.number().positive(),
    currency: z.string().regex(/^[A-Z]{3}$/, "Use a three-letter currency code, like USD"),
  })
  .readonly();
export type Budget = z.infer<typeof budgetSchema>;

/**
 * A challenge is a scenario with a goal: a project to start from (its architecture, request
 * classes, workload and seed), the objectives the service has to meet, and a budget. The prices
 * and the period the budget is judged by belong to the challenge, so that the same architecture
 * is always graded by the same figures and nobody wins by changing the price list.
 */
export const challengeSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/, "Use lowercase words joined by hyphens"),
    version: z.number().int().positive(),
    title: localizedTextSchema,
    /** The situation, told as a brief for the learner. */
    story: localizedTextSchema,
    /** The project the learner starts from. */
    scenario: projectDraftSchema,
    /** What the service has to achieve: a composite objective, evaluated against one run. */
    objectives: sloSpecSchema,
    budget: budgetSchema,
    /** The price list, region and assumptions the budget is judged by. */
    costSettings: costSettingsSchema,
    /** Nudges, from the gentlest to the most telling. */
    hints: z.array(localizedTextSchema).readonly(),
  })
  .readonly();
export type Challenge = z.infer<typeof challengeSchema>;
export type ChallengeInput = z.input<typeof challengeSchema>;

/** Checks and freezes the definition of a challenge. Throws when it is not valid. */
export function defineChallenge(input: ChallengeInput): Challenge {
  return challengeSchema.parse(input);
}

/**
 * The project a learner starts a challenge with: the scenario of the challenge, named in the
 * language asked for, with the objectives and the cost settings of the challenge kept in it, so
 * that the panels of the editor judge the project by what the challenge asks.
 */
export function startChallenge(challenge: Challenge, locale: TemplateLocale): ProjectDraft {
  const name = challenge.title[locale];
  return {
    ...challenge.scenario,
    name,
    architecture: { ...challenge.scenario.architecture, name },
    scenarios: [],
    slos: [challenge.objectives],
    costSettings: challenge.costSettings,
  };
}
