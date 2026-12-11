import { Handle, Position } from "@xyflow/react";
import {
  CATEGORY_LABELS,
  NOT_SIMULATABLE_LABEL,
  PORT_KIND_LABELS,
} from "./component-node.constants";
import type { ComponentNodeData } from "./component-node.types";
import styles from "./ComponentNode.module.css";

interface ComponentNodeProps {
  readonly data: ComponentNodeData;
  readonly isSelected: boolean;
}

/** Presentational node. Selection and data come from the container. */
export function ComponentNode({ data, isSelected }: ComponentNodeProps) {
  return (
    <article
      className={styles["node"]}
      data-selected={isSelected}
      data-simulatable={data.isSimulatable}
      aria-label={`${data.name}, ${data.typeLabel}`}
    >
      <header className={styles["header"]}>
        <h3 className={styles["name"]}>{data.name}</h3>
        <p className={styles["meta"]}>
          {data.typeLabel} · {CATEGORY_LABELS[data.category]}
        </p>
        {data.isSimulatable ? null : (
          <span className={styles["badge"]}>{NOT_SIMULATABLE_LABEL}</span>
        )}
      </header>
      <ul className={styles["ports"]}>
        {data.ports.map((port) => (
          <li key={port.id} className={styles["port"]} data-direction={port.direction}>
            {port.name} ({PORT_KIND_LABELS[port.kind]})
            <Handle
              id={port.id}
              type={port.direction === "input" ? "target" : "source"}
              position={port.direction === "input" ? Position.Left : Position.Right}
              aria-label={`${port.direction} port: ${port.name}`}
            />
          </li>
        ))}
      </ul>
    </article>
  );
}
