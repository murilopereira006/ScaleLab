import type { ComponentCategory } from "@scalelab/application";
import type { PortKind } from "@scalelab/domain";

/** Text labels so that the category is never conveyed by color alone. */
export const CATEGORY_LABELS: Readonly<Record<ComponentCategory, string>> = {
  traffic: "Traffic",
  compute: "Compute",
  networking: "Networking",
  storage: "Storage",
  messaging: "Messaging",
  infrastructure: "Infrastructure",
};

export const PORT_KIND_LABELS: Readonly<Record<PortKind, string>> = {
  request: "request",
  sql: "SQL query",
  cache: "cache lookup",
  message: "message",
};

export const NOT_SIMULATABLE_LABEL = "Not simulatable yet";
