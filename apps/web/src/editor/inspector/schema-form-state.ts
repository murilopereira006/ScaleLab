import type { SchemaField } from "@scalelab/application";

/** How a stored value appears in its input. `null` is an empty input. */
export function formatFieldValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is number => typeof item === "number").join(", ");
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

export type ParsedField =
  | { readonly isValid: true; readonly value: unknown }
  | { readonly isValid: false; readonly error: "required" | "not-a-number" };

/** Converts what the user typed into the value the schema expects. */
export function parseFieldText(field: SchemaField, text: string): ParsedField {
  if (field.kind === "boolean") {
    return { isValid: true, value: text === "true" };
  }
  if (field.kind === "enum") {
    return { isValid: true, value: text };
  }

  if (field.kind === "number-list") {
    const parts = text
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part !== "");
    const numbers = parts.map(Number);
    return numbers.every((number) => Number.isFinite(number))
      ? { isValid: true, value: numbers }
      : { isValid: false, error: "not-a-number" };
  }

  if (text.trim() === "") {
    return field.isNullable
      ? { isValid: true, value: null }
      : { isValid: false, error: "required" };
  }
  const value = Number(text);
  return Number.isFinite(value)
    ? { isValid: true, value }
    : { isValid: false, error: "not-a-number" };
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
