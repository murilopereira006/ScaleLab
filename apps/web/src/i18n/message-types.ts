import type { en } from "./messages.en";

export type MessageKey = keyof typeof en;

type TemplateOf<TKey extends MessageKey> = (typeof en)[TKey] extends string
  ? (typeof en)[TKey]
  : (typeof en)[TKey] extends { readonly other: infer TOther extends string }
    ? TOther
    : never;

type PlaceholderNames<TTemplate extends string> =
  TTemplate extends `${string}{${infer TName}}${infer TRest}`
    ? TName | PlaceholderNames<TRest>
    : never;

/** Parameters a message needs, derived from the placeholders of its English text. */
export type ParametersOf<TKey extends MessageKey> = [PlaceholderNames<TemplateOf<TKey>>] extends [
  never,
]
  ? undefined
  : Readonly<Record<PlaceholderNames<TemplateOf<TKey>>, string | number>>;

/** Rest arguments of `t`: none for plain messages, the parameters object otherwise. */
export type TranslateArguments<TKey extends MessageKey> =
  ParametersOf<TKey> extends undefined ? [] : [parameters: ParametersOf<TKey>];

export type Translate = <TKey extends MessageKey>(
  key: TKey,
  ...args: TranslateArguments<TKey>
) => string;

/** Like `Translate` for keys built at runtime, such as `component.<type>.name`. */
export type TranslateOr = (
  key: string,
  fallback: string,
  parameters?: Readonly<Record<string, string | number>>,
) => string;
