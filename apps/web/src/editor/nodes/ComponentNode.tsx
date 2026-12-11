import { Handle, Position } from "@xyflow/react";
import { useI18n } from "../../i18n";
import type { ComponentNodeData } from "./component-node.types";
import styles from "./ComponentNode.module.css";

interface ComponentNodeProps {
  readonly data: ComponentNodeData;
  readonly isSelected: boolean;
}

/** Presentational node. Selection and data come from the container. */
export function ComponentNode({ data, isSelected }: ComponentNodeProps) {
  const { t, tOr } = useI18n();
  const typeName = tOr(`component.${data.componentType}.name`, data.typeLabel);

  return (
    <article
      className={styles["node"]}
      data-selected={isSelected}
      data-simulatable={data.isSimulatable}
      aria-label={t("node.ariaLabel", { name: data.name, type: typeName })}
    >
      <header className={styles["header"]}>
        <h3 className={styles["name"]}>{data.name}</h3>
        <p className={styles["meta"]}>
          {t("node.meta", { type: typeName, category: t(`category.${data.category}`) })}
        </p>
        {data.isSimulatable ? null : (
          <span className={styles["badge"]}>{t("node.notSimulatable")}</span>
        )}
      </header>
      <ul className={styles["ports"]}>
        {data.ports.map((port) => {
          const portName = tOr(`port.${port.id}`, port.name);
          return (
            <li key={port.id} className={styles["port"]} data-direction={port.direction}>
              {t("node.portLabel", { name: portName, kind: t(`portKind.${port.kind}`) })}
              <Handle
                id={port.id}
                type={port.direction === "input" ? "target" : "source"}
                position={port.direction === "input" ? Position.Left : Position.Right}
                aria-label={t(`node.handleLabel.${port.direction}`, { name: portName })}
              />
            </li>
          );
        })}
      </ul>
    </article>
  );
}
