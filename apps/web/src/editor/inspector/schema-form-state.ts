import type { SchemaField } from "@scalelab/application";

export const REQUIRED_VALUE_MESSAGE = "Enter a value.";
export const NOT_A_NUMBER_MESSAGE = "Enter a number.";

/** How a stored value appears in its input. `null` is an empty input. */
export function formatFieldValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

export type ParsedField =
  | { readonly isValid: true; readonly value: unknown }
  | { readonly isValid: false; readonly message: string };

/** Converts what the user typed into the value the schema expects. */
export function parseFieldText(field: SchemaField, text: string): ParsedField {
  if (field.kind === "boolean") {
    return { isValid: true, value: text === "true" };
  }
  if (field.kind === "enum") {
    return { isValid: true, value: text };
  }

  if (text.trim() === "") {
    return field.isNullable
      ? { isValid: true, value: null }
      : { isValid: false, message: REQUIRED_VALUE_MESSAGE };
  }
  const value = Number(text);
  return Number.isFinite(value)
    ? { isValid: true, value }
    : { isValid: false, message: NOT_A_NUMBER_MESSAGE };
}

/** Message for a value the schema rejected, taking the first issue for the field. */
export function pickFieldErrors(
  issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[],
): Readonly<Record<string, string>> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const [key] = issue.path;
    if (typeof key === "string" && errors[key] === undefined) {
      errors[key] = issue.message;
    }
  }
  return errors;
}
