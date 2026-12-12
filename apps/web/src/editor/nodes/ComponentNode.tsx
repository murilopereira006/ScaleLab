import { Handle, Position } from "@xyflow/react";
import { useI18n } from "../../i18n";
import { formatUtilization } from "../preview/format-preview";
import type { ComponentNodeData } from "./component-node.types";
import styles from "./ComponentNode.module.css";

interface ComponentNodeProps {
  readonly data: ComponentNodeData;
  readonly isSelected: boolean;
}

/** Presentational node. Selection and data come from the container. */
export function ComponentNode({ data, isSelected }: ComponentNodeProps) {
  const i18n = useI18n();
  const { t, tOr } = i18n;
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
      {data.estimate === undefined ? null : (
        <p className={styles["estimate"]} data-status={data.estimate.status}>
          {t("node.estimate", {
            resource: t(`preview.resource.${data.estimate.resource}`),
            utilization: formatUtilization(data.estimate.utilization, i18n),
            status: t(`preview.status.${data.estimate.status}`),
          })}
        </p>
      )}
      <ul className={styles["ports"]}>
        {data.ports.map((port) => {
          const portName = tOr(`port.${port.id}`, port.name);
          return (
            <li key={port.id} className={styles["port"]} data-direction={port.direction}>
              {portName}{" "}
              <span className={styles["portKind"]} data-port-kind={port.kind}>
                {t("node.portKind", { kind: t(`portKind.${port.kind}`) })}
              </span>
              <Handle
                id={port.id}
                type={port.direction === "input" ? "target" : "source"}
                position={port.direction === "input" ? Position.Left : Position.Right}
                // The port is named by the text beside it; the handle is only where to drag from.
                aria-hidden="true"
              />
            </li>
          );
        })}
      </ul>
    </article>
  );
}
