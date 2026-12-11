import type { AnalyticalResult } from "@scalelab/analytical-engine";
import { useI18n } from "../../i18n";
import {
  describeResource,
  describeStatus,
  formatLatency,
  formatUtilization,
} from "./format-preview";
import { readLatestResult, type PreviewState } from "./preview-store";

interface PreviewPanelProps {
  readonly preview: PreviewState;
  /** Display name of a node, from its id. */
  readonly nameOfNode: (nodeId: string) => string;
  readonly nameOfClass: (requestClassId: string) => string;
}

function Results({
  result,
  nameOfNode,
  nameOfClass,
}: Omit<PreviewPanelProps, "preview"> & { result: AnalyticalResult }) {
  const i18n = useI18n();
  const { t, formatNumber } = i18n;
  const loaded = result.nodes.filter(
    (node) => node.resources.length > 0 || node.arrivalRatePerSecond > 0,
  );
  const { bottleneck, headroom } = result;

  return (
    <div className="flex flex-col gap-4">
      <p>
        {t("preview.operatingRate", {
          rate: formatNumber(result.operatingRatePerSecond, { maximumFractionDigits: 1 }),
        })}
      </p>

      <section aria-labelledby="preview-bottleneck">
        <h3 id="preview-bottleneck" className="font-semibold">
          {t("preview.bottleneckTitle")}
        </h3>
        {bottleneck === null ? (
          <p className="text-content-muted">{t("preview.noBottleneck")}</p>
        ) : (
          <>
            <p>
              {t("preview.bottleneck", {
                resource: describeResource(bottleneck.resource, i18n),
                node: nameOfNode(bottleneck.nodeId),
                utilization: formatUtilization(bottleneck.utilization, i18n),
              })}
            </p>
            {headroom.factor === null || headroom.maxSustainableRatePerSecond === null ? null : (
              <p className="text-content-muted">
                {headroom.factor >= 1
                  ? t("preview.headroom", {
                      factor: formatNumber(headroom.factor, { maximumFractionDigits: 1 }),
                      rate: formatNumber(headroom.maxSustainableRatePerSecond, {
                        maximumFractionDigits: 0,
                      }),
                    })
                  : t("preview.overCapacity", {
                      percent: formatNumber(headroom.factor, {
                        style: "percent",
                        maximumFractionDigits: 0,
                      }),
                    })}
              </p>
            )}
          </>
        )}
      </section>

      <section aria-labelledby="preview-nodes">
        <h3 id="preview-nodes" className="font-semibold">
          {t("preview.nodesTitle")}
        </h3>
        <table className="w-full text-left">
          <thead className="text-content-muted">
            <tr>
              <th scope="col">{t("preview.col.component")}</th>
              <th scope="col">{t("preview.col.arrival")}</th>
              <th scope="col">{t("preview.col.resource")}</th>
              <th scope="col">{t("preview.col.utilization")}</th>
              <th scope="col">{t("preview.col.status")}</th>
            </tr>
          </thead>
          <tbody>
            {loaded.map((node) => (
              <tr key={node.nodeId}>
                <th scope="row" className="font-normal">
                  {nameOfNode(node.nodeId)}
                </th>
                <td>{formatNumber(node.arrivalRatePerSecond, { maximumFractionDigits: 1 })}</td>
                <td>
                  {node.worstResource === null ? "–" : describeResource(node.worstResource, i18n)}
                </td>
                <td>
                  {node.resources.length === 0
                    ? "–"
                    : formatUtilization(
                        Math.max(0, ...node.resources.map((usage) => usage.utilization)),
                        i18n,
                      )}
                </td>
                <td>{describeStatus(node.status, i18n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="preview-classes">
        <h3 id="preview-classes" className="font-semibold">
          {t("preview.classesTitle")}
        </h3>
        <ul>
          {result.classes.map((entry) => (
            <li key={entry.requestClassId}>
              {t("preview.classLine", {
                name: nameOfClass(entry.requestClassId),
                rate: formatNumber(entry.arrivalRatePerSecond, { maximumFractionDigits: 1 }),
                latency: formatLatency(entry.meanLatencyMs, i18n),
              })}
              {entry.exceedsClientTimeout
                ? ` ${t("preview.exceedsTimeout", { timeout: formatNumber(entry.clientTimeoutMs) })}`
                : ""}
            </li>
          ))}
        </ul>
      </section>

      {result.caches.length === 0 ? null : (
        <section aria-labelledby="preview-caches">
          <h3 id="preview-caches" className="font-semibold">
            {t("preview.cachesTitle")}
          </h3>
          <ul>
            {result.caches.map((cache) => (
              <li key={cache.nodeId}>
                {t("preview.cacheLine", {
                  name: nameOfNode(cache.nodeId),
                  hit: formatNumber(cache.hitRatio, { style: "percent", maximumFractionDigits: 0 }),
                  seconds: formatNumber(cache.warmUpSeconds, { maximumFractionDigits: 1 }),
                })}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.asyncPaths.length === 0 ? null : (
        <section aria-labelledby="preview-async">
          <h3 id="preview-async" className="font-semibold">
            {t("preview.asyncTitle")}
          </h3>
          <ul>
            {result.asyncPaths.map((path) => (
              <li key={path.queueNodeId}>
                {t("preview.asyncLine", {
                  name: nameOfNode(path.queueNodeId),
                  status: describeStatus(path.status, i18n),
                  latency: formatLatency(path.jobLatencyMs, i18n),
                })}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** The analytical estimate, always labelled as an estimate of a model and not a measurement. */
export function PreviewPanel({ preview, nameOfNode, nameOfClass }: PreviewPanelProps) {
  const { t } = useI18n();
  const latest = readLatestResult(preview);

  return (
    <div className="flex flex-col gap-3 p-4 text-sm">
      <p className="rounded-sm border border-border bg-surface-raised px-3 py-2 text-content-muted">
        {t("preview.estimateLabel")}
      </p>
      {preview.status === "incomplete" ? (
        <p role="status">{t("preview.incomplete", { count: preview.issueCount })}</p>
      ) : null}
      {preview.status === "analyzing" ? <p role="status">{t("preview.analyzing")}</p> : null}
      {preview.status === "failed" ? <p role="alert">{t("preview.failed")}</p> : null}
      {latest === null || preview.status === "incomplete" ? null : (
        <Results result={latest} nameOfNode={nameOfNode} nameOfClass={nameOfClass} />
      )}
    </div>
  );
}
