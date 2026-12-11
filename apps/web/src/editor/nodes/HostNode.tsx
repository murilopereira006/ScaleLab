import type { HostNodeData } from "./host-node.types";
import styles from "./host-node.module.css";

interface HostNodeProps {
  readonly data: HostNodeData;
  readonly isSelected: boolean;
}

/** A physical server drawn as a region. Nodes dropped inside it share its resources. */
export function HostNode({ data, isSelected }: HostNodeProps) {
  const nestedLabel =
    data.nestedCount === 1 ? "1 nested component" : `${data.nestedCount} nested components`;

  return (
    <section
      className={styles["host"]}
      data-selected={isSelected}
      aria-label={`${data.name}, ${data.typeLabel}, ${nestedLabel}`}
    >
      <header className={styles["header"]}>
        <h3 className={styles["name"]}>{data.name}</h3>
        <p className={styles["meta"]}>
          {data.typeLabel} · {nestedLabel}
        </p>
      </header>
    </section>
  );
}
