import type { ResourceKind, UtilizationStatus } from "@scalelab/simulation-core";
import type { I18nContextValue } from "../../i18n";

/** "42%" for a utilization of 0.42, and "over 999%" instead of absurd figures. */
export function formatUtilization(
  utilization: number,
  { formatNumber, t }: Pick<I18nContextValue, "formatNumber" | "t">,
): string {
  if (!Number.isFinite(utilization)) {
    return t("preview.unbounded");
  }
  return formatNumber(Math.min(utilization, 9.99), { style: "percent", maximumFractionDigits: 0 });
}

/** A time in milliseconds, or a word when the system cannot keep up. */
export function formatLatency(
  latencyMs: number,
  { formatNumber, t }: Pick<I18nContextValue, "formatNumber" | "t">,
): string {
  if (!Number.isFinite(latencyMs)) {
    return t("preview.noKeepUp");
  }
  return t("preview.milliseconds", {
    value: formatNumber(latencyMs, { maximumFractionDigits: 1 }),
  });
}

export function describeResource(
  resource: ResourceKind,
  { t }: Pick<I18nContextValue, "t">,
): string {
  return t(`preview.resource.${resource}`);
}

export function describeStatus(
  status: UtilizationStatus,
  { t }: Pick<I18nContextValue, "t">,
): string {
  return t(`preview.status.${status}`);
}
