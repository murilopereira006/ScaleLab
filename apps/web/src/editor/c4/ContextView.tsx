import { useI18n } from "../../i18n";
import type { MessageKey } from "../../i18n/message-types";
import { C4Diagram, type DiagramBox } from "./C4Diagram";
import { layoutContext } from "./c4-layout";
import type { C4ContextModel, C4Element } from "./c4-model";
import { RelationshipList } from "./RelationshipList";

interface ContextViewProps {
  readonly model: C4ContextModel;
  /** Opens a system at the containers level. */
  readonly onOpenSystem?: (systemId: string) => void;
}

const KIND_LABEL: Readonly<Record<C4Element["kind"], MessageKey>> = {
  person: "c4.kind.person",
  system: "c4.kind.system",
  unassigned: "c4.kind.unassigned",
};

/**
 * The context level of C4: people and systems, and what each depends on. Every element and
 * relationship is also written out in the list below the drawing, so the view does not rely on
 * seeing it.
 */
export function ContextView({ model, onOpenSystem }: ContextViewProps) {
  const { t } = useI18n();
  if (model.elements.length === 0) {
    return <p className="text-content-muted">{t("c4.empty")}</p>;
  }
  const nameOf = (element: C4Element) =>
    element.kind === "unassigned" ? t("c4.unassignedName") : element.name;
  const boxes = model.elements.map((element): DiagramBox => ({
    id: element.id,
    title: nameOf(element),
    kind: t(KIND_LABEL[element.kind]),
    ...(element.kind === "person"
      ? {}
      : { detail: t("c4.components", { count: element.componentCount }) }),
    shape: element.kind === "person" ? "person" : "system",
    isDashed: element.kind === "unassigned",
    ...(element.kind === "system" && onOpenSystem !== undefined
      ? { openLabel: t("c4.open", { name: element.name }) }
      : {}),
  }));
  return (
    <div className="flex flex-col gap-3">
      <C4Diagram
        label={t("c4.context.label")}
        layout={layoutContext(model)}
        boxes={boxes}
        relationships={model.relationships.map((relationship) => ({
          ...relationship,
          label: String(relationship.connectionCount),
        }))}
        {...(onOpenSystem === undefined ? {} : { onOpen: onOpenSystem })}
      />
      <RelationshipList
        relationships={model.relationships}
        nameOf={(id) => {
          const element = model.elements.find((entry) => entry.id === id);
          return element === undefined ? id : nameOf(element);
        }}
      />
    </div>
  );
}
