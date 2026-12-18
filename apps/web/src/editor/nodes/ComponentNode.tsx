import { LoadMeter, PixelIcon, StatusBadge, type LoadTone } from "@scalelab/ui";
import pixelStyles from "@scalelab/ui/pixel.module.css";
import { Handle, Position } from "@xyflow/react";
import { useI18n } from "../../i18n";
import { formatUtilization } from "../preview/format-preview";
import { componentIconName } from "./component-icon";
import type { ComponentNodeData } from "./component-node.types";
import styles from "./ComponentNode.module.css";

interface ComponentNodeProps {
  readonly data: ComponentNodeData;
  readonly isSelected: boolean;
}

/** The state the node is drawn in: the run being shown wins over the estimate. */
function loadToneOf(data: ComponentNodeData): LoadTone | undefined {
  if (data.live !== undefined) {
    return data.live.isDown ? "down" : data.live.status;
  }
  return data.estimate?.status;
}

/** Presentational node. Selection and data come from the container. */
export function ComponentNode({ data, isSelected }: ComponentNodeProps) {
  const i18n = useI18n();
  const { t, tOr } = i18n;
  const typeName = tOr(`component.${data.componentType}.name`, data.typeLabel);
  const estimate = data.estimate;
  const live = data.live;
  const tone = loadToneOf(data);

  return (
    <article
      className={`${pixelStyles["box"] ?? ""} ${styles["node"] ?? ""}`}
      data-selected={isSelected}
      data-simulatable={data.isSimulatable}
      data-tone={tone}
      aria-label={t("node.ariaLabel", { name: data.name, type: typeName })}
    >
      <header className={styles["header"]}>
        <span className={styles["icon"]}>
          <PixelIcon name={componentIconName(data.componentType)} size={24} />
        </span>
        <span className={styles["titles"]}>
          <h3 className={styles["name"]}>{data.name}</h3>
          <p className={styles["meta"]}>
            {t("node.meta", { type: typeName, category: t(`category.${data.category}`) })}
          </p>
        </span>
      </header>
      {data.isSimulatable ? null : <p className={styles["badge"]}>{t("node.notSimulatable")}</p>}
      {live === undefined || tone === undefined ? null : (
        <div className={styles["load"]} data-live="true">
          <StatusBadge
            tone={tone}
            label={
              live.isDown
                ? t("node.down")
                : t("node.live", {
                    status: t(`preview.status.${live.status}`),
                    utilization: formatUtilization(live.utilization, i18n),
                    queued: i18n.formatNumber(live.queued, { maximumFractionDigits: 0 }),
                  })
            }
          />
          <LoadMeter
            value={live.isDown ? 0 : live.utilization}
            tone={tone}
            label={t("node.liveMeter")}
          />
        </div>
      )}
      {live !== undefined || estimate === undefined || tone === undefined ? null : (
        <div className={styles["load"]}>
          <StatusBadge
            tone={tone}
            label={t("node.estimate", {
              resource: t(`preview.resource.${estimate.resource}`),
              utilization: formatUtilization(estimate.utilization, i18n),
              status: t(`preview.status.${estimate.status}`),
            })}
          />
          <LoadMeter
            value={estimate.utilization}
            tone={tone}
            label={t(`preview.resource.${estimate.resource}`)}
          />
        </div>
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
