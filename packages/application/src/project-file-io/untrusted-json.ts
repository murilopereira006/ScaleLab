import { ValidationError } from "@scalelab/domain";
import { FORBIDDEN_JSON_KEYS, UNTRUSTED_JSON_LIMITS } from "./project-file-limits";

interface JsonLimits {
  readonly maxDepth: number;
  readonly maxValues: number;
  readonly maxStringLength: number;
}

function refuse(
  code: string,
  message: string,
  params: Readonly<Record<string, string | number>>,
): ValidationError {
  return new ValidationError(message, [{ code, message, path: [], params }]);
}

/**
 * Looks at the shape of a parsed JSON document without reading its meaning, and refuses what no
 * project file needs and what would make the later steps expensive or unsafe: nesting too deep,
 * too many values, very long texts, numbers that are not finite (a literal such as `1e999` is
 * read as infinity) and keys that name the prototype of an object.
 *
 * It walks the document with a list instead of recursion, so a deeply nested document cannot
 * overflow the stack, and it stops at the first thing it refuses, so the work it does is bounded
 * by the limits and not by the size of the document.
 *
 * @throws ValidationError naming what was refused.
 */
export function checkUntrustedJson(
  document: unknown,
  limits: JsonLimits = UNTRUSTED_JSON_LIMITS,
): void {
  const pending: { value: unknown; depth: number }[] = [{ value: document, depth: 1 }];
  let seen = 0;
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const { value, depth } = next;
    seen += 1;
    if (seen > limits.maxValues) {
      throw refuse("TOO_COMPLEX", "The file has too many values.", { maximum: limits.maxValues });
    }
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw refuse("NON_FINITE_NUMBER", "The file has a number that is not finite.", {});
    }
    if (typeof value === "string" && value.length > limits.maxStringLength) {
      throw refuse("STRING_TOO_LONG", "The file has a text that is too long.", {
        maximum: limits.maxStringLength,
      });
    }
    if (typeof value !== "object" || value === null) {
      continue;
    }
    if (depth > limits.maxDepth) {
      throw refuse("DEPTH_EXCEEDED", "The file is nested too deeply.", {
        maximum: limits.maxDepth,
      });
    }
    if (Array.isArray(value)) {
      for (const item of value as unknown[]) {
        pending.push({ value: item, depth: depth + 1 });
      }
      continue;
    }
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_JSON_KEYS.includes(key)) {
        throw refuse("FORBIDDEN_KEY", `The file has a key that is not allowed: "${key}".`, { key });
      }
      pending.push({ value: (value as Record<string, unknown>)[key], depth: depth + 1 });
    }
  }
}
