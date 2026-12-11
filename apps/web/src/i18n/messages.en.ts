import type { PluralMessage } from "./i18n.types";

/**
 * English is the source of truth: the keys and the parameters of every message come from this
 * object. Placeholders are written `{name}`. A plural message needs `{count}`.
 */
export const en = {
  "app.name": "ScaleLab",
  "shell.region.palette": "Component palette",
  "shell.region.canvas": "Architecture canvas",
  "shell.region.inspector": "Inspector",
  "shell.region.analysis": "Analysis panel",
  "language.label": "Language",
  "language.option.en": "English",
  "language.option.pt-BR": "Português (Brasil)",
  "theme.label": "Theme",
  "theme.option.system": "System",
  "theme.option.light": "Light",
  "theme.option.dark": "Dark",
} as const satisfies Readonly<Record<string, string | PluralMessage>>;
