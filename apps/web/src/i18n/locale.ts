import { LOCALES, type Locale } from "./i18n.types";

export const LOCALE_STORAGE_KEY = "scalelab.locale";
export const DEFAULT_LOCALE: Locale = "en";

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

/** Picks the first language the browser lists that the app supports: any Portuguese is pt-BR. */
export function detectLocale(browserLanguages: readonly string[]): Locale {
  for (const language of browserLanguages) {
    const primaryTag = language.toLowerCase().split("-")[0];
    if (primaryTag === "pt") {
      return "pt-BR";
    }
    if (primaryTag === "en") {
      return "en";
    }
  }
  return DEFAULT_LOCALE;
}

/** The saved choice, or null when the user never chose or storage is unavailable. */
export function readStoredLocale(storage: Storage = window.localStorage): Locale | null {
  try {
    const stored = storage.getItem(LOCALE_STORAGE_KEY);
    return isLocale(stored) ? stored : null;
  } catch {
    return null;
  }
}

/** Best effort: the language still changes for this session when storage is unavailable. */
export function writeStoredLocale(locale: Locale, storage: Storage = window.localStorage): boolean {
  try {
    storage.setItem(LOCALE_STORAGE_KEY, locale);
    return true;
  } catch {
    return false;
  }
}

export function resolveInitialLocale(): Locale {
  return readStoredLocale() ?? detectLocale(window.navigator.languages);
}
