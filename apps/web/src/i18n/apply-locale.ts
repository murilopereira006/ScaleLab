import { z } from "zod";
import type { Locale } from "./i18n.types";

/** Makes the document and the schema validation messages follow the interface language. */
export function applyLocale(locale: Locale, root: HTMLElement = document.documentElement): void {
  root.lang = locale;
  z.config(locale === "pt-BR" ? z.locales.pt() : z.locales.en());
}
