import type { PluralMessage } from "./i18n.types";

/**
 * English is the source of truth: the keys and the parameters of every message come from this
 * object. Placeholders are written `{name}`. A plural message needs `{count}`.
 */
export const en = {
  "app.name": "ScaleLab",
} as const satisfies Readonly<Record<string, string | PluralMessage>>;
