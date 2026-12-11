import type { Locale, Message, MessageParameters } from "./i18n.types";
import type { MessageKey, Translate, TranslateOr } from "./message-types";
import { en } from "./messages.en";
import { ptBR } from "./messages.pt-BR";

const catalogs: Readonly<Record<Locale, Readonly<Record<string, Message>>>> = {
  en,
  "pt-BR": ptBR,
};

export function isMessageKey(key: string): key is MessageKey {
  return key in en;
}

function interpolate(template: string, parameters: MessageParameters | undefined): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = parameters?.[name];
    return value === undefined ? placeholder : String(value);
  });
}

function pickText(
  message: Message,
  locale: Locale,
  parameters: MessageParameters | undefined,
): string {
  if (typeof message === "string") {
    return message;
  }
  const count = Number(parameters?.["count"]);
  return new Intl.PluralRules(locale).select(count) === "one" ? message.one : message.other;
}

function lookup(
  locale: Locale,
  key: string,
  parameters: MessageParameters | undefined,
): string | null {
  const message = catalogs[locale][key];
  return message === undefined
    ? null
    : interpolate(pickText(message, locale, parameters), parameters);
}

export function createTranslator(locale: Locale): Translate {
  return (key, ...args) => {
    const [parameters] = args as [MessageParameters | undefined];
    // A key that exists in English always exists in every catalog, which the types enforce.
    return lookup(locale, key, parameters) ?? key;
  };
}

/**
 * Translates a key assembled at runtime. When no message exists, for example for a component
 * added to the catalog before its translation, the fallback is used instead.
 */
export function createLooseTranslator(locale: Locale): TranslateOr {
  return (key, fallback, parameters) => lookup(locale, key, parameters) ?? fallback;
}
