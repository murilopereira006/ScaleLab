import { useI18n } from "../../i18n";
import type { C4Relationship } from "./c4-model";

interface RelationshipListProps {
  readonly relationships: readonly C4Relationship[];
  readonly nameOf: (id: string) => string;
}

/** The relationships written out: the text alternative of a diagram. */
export function RelationshipList({ relationships, nameOf }: RelationshipListProps) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="c4-relationships">
      <h3 id="c4-relationships" className="font-semibold">
        {t("c4.relationships")}
      </h3>
      {relationships.length === 0 ? (
        <p className="text-content-muted">{t("c4.noRelationships")}</p>
      ) : (
        <ul className="list-disc pl-5 text-sm">
          {relationships.map((relationship) => (
            <li key={`${relationship.sourceId}>${relationship.targetId}`}>
              {t("c4.relationship", {
                source: nameOf(relationship.sourceId),
                target: nameOf(relationship.targetId),
                count: relationship.connectionCount,
              })}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
