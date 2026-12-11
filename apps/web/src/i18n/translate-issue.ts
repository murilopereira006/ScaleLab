import type { I18nContextValue } from "./I18nProvider";

/** The part of a validation issue the interface needs. */
export interface TranslatableIssue {
  readonly code: string;
  /** English text, used when no translation exists. */
  readonly message: string;
  readonly params?: Readonly<Record<string, string | number>> | undefined;
}

/** Parameters that name a kind of port and are shown to the user in words. */
const PORT_KIND_PARAMETERS = ["sourceKind", "targetKind"] as const;

/** Parameters that decide which wording of a message applies. */
function readVariant(issue: TranslatableIssue): string | undefined {
  const params = issue.params ?? {};
  const variant =
    issue.code === "DUPLICATE_ID"
      ? params["kind"]
      : issue.code === "UNKNOWN_EDGE_NODE"
        ? params["end"]
        : issue.code === "LIMIT_EXCEEDED"
          ? params["item"]
          : issue.code === "INVALID_WORKLOAD" || issue.code === "UNSUPPORTED_SCHEMA_VERSION"
            ? params["reason"]
            : undefined;
  return variant === undefined ? undefined : String(variant);
}

function prepareParameters(
  params: Readonly<Record<string, string | number>>,
  { tOr }: Pick<I18nContextValue, "tOr">,
): Record<string, string | number> {
  const prepared: Record<string, string | number> = { ...params };
  for (const name of PORT_KIND_PARAMETERS) {
    const kind = params[name];
    if (typeof kind === "string") {
      prepared[name] = tOr(`portKind.${kind}`, kind);
    }
  }
  const sourcePortId = params["sourcePortId"];
  const targetPortId = params["targetPortId"];
  if (typeof sourcePortId === "string") {
    prepared["sourcePort"] = tOr(
      `port.${sourcePortId}`,
      String(params["sourcePortName"] ?? sourcePortId),
    );
  }
  if (typeof targetPortId === "string") {
    prepared["targetPort"] = tOr(
      `port.${targetPortId}`,
      String(params["targetPortName"] ?? targetPortId),
    );
  }
  return prepared;
}

function translateWith(
  prefix: "issue" | "connection",
  issue: TranslatableIssue,
  i18n: I18nContextValue,
): string {
  const variant = prefix === "issue" ? readVariant(issue) : undefined;
  const parameters = prepareParameters(issue.params ?? {}, i18n);
  const generic = i18n.tOr(`${prefix}.${issue.code}`, issue.message, parameters);
  return variant === undefined
    ? generic
    : i18n.tOr(`${prefix}.${issue.code}.${variant}`, generic, parameters);
}

/** Text of a validation issue in the interface language, or its English message as a fallback. */
export function translateIssue(issue: TranslatableIssue, i18n: I18nContextValue): string {
  return translateWith("issue", issue, i18n);
}

/** Text explaining why a connection was refused, in the interface language. */
export function translateConnectionRejection(
  rejection: TranslatableIssue,
  i18n: I18nContextValue,
): string {
  return translateWith("connection", rejection, i18n);
}
