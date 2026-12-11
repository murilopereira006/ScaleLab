import { createContext, useCallback, useMemo, useState, type ReactNode } from "react";
import { applyLocale } from "./apply-locale";
import type { Locale } from "./i18n.types";
import { resolveInitialLocale, writeStoredLocale } from "./locale";
import type { Translate, TranslateOr } from "./message-types";
import { createLooseTranslator, createTranslator } from "./translate";

export interface I18nContextValue {
  readonly locale: Locale;
  readonly setLocale: (locale: Locale) => void;
  readonly t: Translate;
  readonly tOr: TranslateOr;
  readonly formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  /** Joins items the way the language does: "a, b and c" or "a, b e c". */
  readonly formatList: (items: readonly string[]) => string;
}

export function createI18nContextValue(
  locale: Locale,
  setLocale: (locale: Locale) => void = () => undefined,
): I18nContextValue {
  return {
    locale,
    setLocale,
    t: createTranslator(locale),
    tOr: createLooseTranslator(locale),
    formatNumber: (value, options) => new Intl.NumberFormat(locale, options).format(value),
    formatList: (items) =>
      new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(items),
  };
}

/** Without a provider, components speak English: unit tests do not need to wrap anything. */
export const I18nContext = createContext<I18nContextValue>(createI18nContextValue("en"));

interface I18nProviderProps {
  /** Overrides the language detected from the saved choice or the browser. */
  readonly initialLocale?: Locale;
  readonly children: ReactNode;
}

export function I18nProvider({ initialLocale, children }: I18nProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(() => initialLocale ?? resolveInitialLocale());

  const setLocale = useCallback((nextLocale: Locale) => {
    setLocaleState(nextLocale);
    writeStoredLocale(nextLocale);
    applyLocale(nextLocale);
  }, []);

  const value = useMemo(() => createI18nContextValue(locale, setLocale), [locale, setLocale]);
  // Applied while rendering so that the first render already uses the right validation messages.
  applyLocale(locale);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
