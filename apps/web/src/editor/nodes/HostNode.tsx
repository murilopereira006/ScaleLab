import { useI18n } from "../../i18n";
import type { HostNodeData } from "./host-node.types";
import styles from "./host-node.module.css";

interface HostNodeProps {
  readonly data: HostNodeData;
  readonly isSelected: boolean;
}

/** A physical server drawn as a region. Nodes dropped inside it share its resources. */
export function HostNode({ data, isSelected }: HostNodeProps) {
  const { t, tOr } = useI18n();
  const typeName = tOr(`component.${data.componentType}.name`, data.typeLabel);
  const nested = t("host.nested", { count: data.nestedCount });

  return (
    <section
      className={styles["host"]}
      data-selected={isSelected}
      aria-label={t("host.ariaLabel", { name: data.name, type: typeName, nested })}
    >
      <header className={styles["header"]}>
        <h3 className={styles["name"]}>{data.name}</h3>
        <p className={styles["meta"]}>{t("node.meta", { type: typeName, category: nested })}</p>
      </header>
    </section>
  );
}
