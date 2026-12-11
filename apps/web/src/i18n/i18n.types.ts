export const LOCALES = ["en", "pt-BR"] as const;
export type Locale = (typeof LOCALES)[number];

/** A message with one text for the singular and one for every other quantity. */
export interface PluralMessage {
  readonly one: string;
  readonly other: string;
}

export type Message = string | PluralMessage;

export type MessageParameter = string | number;
export type MessageParameters = Readonly<Record<string, MessageParameter>>;
