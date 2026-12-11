import { z } from "zod";

const MAX_IDENTIFIER_LENGTH = 128;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** Shared shape of every entity identifier. Each caller adds its own nominal brand. */
export function createIdentifierSchema() {
  return z
    .string()
    .min(1)
    .max(MAX_IDENTIFIER_LENGTH)
    .regex(IDENTIFIER_PATTERN, "Identifiers may contain letters, digits, '-' and '_'");
}
