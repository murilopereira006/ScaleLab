import { z } from "zod";
import { requestClassIdSchema, requestStepSchema } from "../request-class";
import { requestClassShareSchema, workloadProfileSchema } from "../workload";
import { arrivalModelSchema } from "../workload";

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
