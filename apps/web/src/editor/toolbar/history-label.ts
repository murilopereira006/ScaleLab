import type { I18nContextValue } from "../../i18n";
import { componentRegistry } from "../component-registry";

const ADD_PREFIX = "Add ";

/**
 * Commands describe themselves in English. This turns that description into the interface
 * language: fixed descriptions have a message each, and "Add <component>" is built from the
 * translated name of the component.
 */
export function translateHistoryLabel(label: string, { t, tOr }: I18nContextValue): string {
  const fixed = tOr(`history.${label}`, "");
  if (fixed !== "") {
    return fixed;
  }
  if (label.startsWith(ADD_PREFIX)) {
    const catalogName = label.slice(ADD_PREFIX.length);
    const definition = componentRegistry
      .list()
      .find((candidate) => candidate.displayName === catalogName);
    if (definition !== undefined) {
      return t("history.addComponent", {
        name: tOr(`component.${definition.type}.name`, definition.displayName),
      });
    }
  }
  return label;
}
