import { useI18n } from "../../i18n";
import { C4Diagram, type DiagramBox } from "./C4Diagram";
import { layoutContainers } from "./c4-layout";
import type { C4ContainersModel } from "./c4-model";
import { RelationshipList } from "./RelationshipList";

interface ContainersViewProps {
  readonly model: C4ContainersModel;
  /** Names a component type in words, such as "Application server". */
  readonly nameOfType: (componentType: string) => string;
  /** Opens a collapsed system: the view then follows it. */
  readonly onOpenSystem?: (systemId: string) => void;
}

/**
 * The containers level of C4: the components inside the boundary of each expanded system, and the
 * people and the collapsed systems around them. As in the context view, everything is also
 * written out as text.
 */
export function ContainersView({ model, nameOfType, onOpenSystem }: ContainersViewProps) {
  const { t } = useI18n();
  const containers = model.boundaries.flatMap((boundary) => boundary.containers);
  if (containers.length === 0 && model.outside.length === 0) {
    return <p className="text-content-muted">{t("c4.empty")}</p>;
  }
  const names = new Map<string, string>([
    ...model.outside.map((element): [string, string] => [
      element.id,
      element.kind === "unassigned" ? t("c4.unassignedName") : element.name,
    ]),
    ...containers.map((container): [string, string] => [container.id, container.name]),
  ]);
  const boxes: DiagramBox[] = [
    ...model.outside.map((element): DiagramBox => ({
      id: element.id,
      title: names.get(element.id) ?? element.id,
      kind: t(
        element.kind === "person"
          ? "c4.kind.person"
          : element.kind === "unassigned"
            ? "c4.kind.unassigned"
            : "c4.kind.system",
      ),
      ...(element.kind === "person"
        ? {}
        : { detail: t("c4.components", { count: element.componentCount }) }),
      shape: element.kind === "person" ? "person" : "system",
      isDashed: element.kind === "unassigned",
      ...(element.kind === "system" && onOpenSystem !== undefined
        ? { openLabel: t("c4.open", { name: element.name }) }
        : {}),
    })),
    ...containers.map((container): DiagramBox => ({
      id: container.id,
      title: container.name,
      kind: t("c4.kind.container", { type: nameOfType(container.componentType) }),
      ...(container.alsoIn.length === 0
        ? {}
        : { detail: t("c4.alsoIn", { systems: container.alsoIn.join(", ") }) }),
      shape: "container",
    })),
  ];
  return (
    <div className="flex flex-col gap-3">
      <C4Diagram
        label={t("c4.containers.label")}
        layout={layoutContainers(model)}
        boxes={boxes}
        boundaries={model.boundaries.map((boundary) => ({
          id: boundary.id,
          title: boundary.kind === "unassigned" ? t("c4.unassignedName") : boundary.name,
          isDashed: boundary.kind === "unassigned",
        }))}
        relationships={model.relationships.map((relationship) => ({
          ...relationship,
          label: String(relationship.connectionCount),
        }))}
        {...(onOpenSystem === undefined ? {} : { onOpen: onOpenSystem })}
      />
      <RelationshipList relationships={model.relationships} nameOf={(id) => names.get(id) ?? id} />
    </div>
  );
}
