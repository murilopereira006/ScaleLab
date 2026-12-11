import type { z } from "zod";
import { ValidationError, type ValidationIssue } from "../errors";

export function createValidationErrorFromZod(message: string, error: z.ZodError): ValidationError {
  const issues: ValidationIssue[] = error.issues.map((issue) => ({
    code: issue.code,
    message: issue.message,
    path: issue.path.filter((segment): segment is string | number => typeof segment !== "symbol"),
  }));
  return new ValidationError(message, issues, { cause: error });
}
