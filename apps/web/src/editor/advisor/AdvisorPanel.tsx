import type { Evidence, Recommendation } from "@scalelab/advisor";
import type { BeforeAfterResult, Comparison, ComparedMetric } from "@scalelab/application";
import type { SloEvaluation } from "@scalelab/domain";
import { useI18n } from "../../i18n";

/** What happened to the comparison of one recommendation. */
export type ExperimentState =
  | { readonly status: "running" }
  | { readonly status: "failed"; readonly message: string }
  | {
      readonly status: "done";
      readonly result: BeforeAfterResult;
      readonly currency: string | null;
    };

interface AdvisorPanelProps {
  /** Null while the project is not complete enough to be analyzed. */
  readonly recommendations: readonly Recommendation[] | null;
  readonly nameOfNode: (nodeId: string) => string;
  readonly experiments: Readonly<Record<string, ExperimentState | undefined>>;
  readonly onCompare: (recommendation: Recommendation) => void;
  readonly onApply: (recommendation: Recommendation) => void;
  readonly applied: string | null;
  readonly objectives: { readonly p95Ms: number; readonly availabilityPercent: number };
  readonly onObjectives: (value: { p95Ms: number; availabilityPercent: number }) => void;
}

const SEVERITY_SYMBOL = { info: "ℹ", warning: "▲", critical: "✖" } as const;
const VERDICT_SYMBOL = { better: "▲", worse: "▼", same: "=", unknown: "?" } as const;
const FIELD = "w-28 rounded border border-border bg-surface-raised px-2 py-1";

export function AdvisorPanel({
  recommendations,
  nameOfNode,
  experiments,
  onCompare,
  onApply,
  applied,
  objectives,
  onObjectives,
}: AdvisorPanelProps) {
  const { t, tOr, formatNumber } = useI18n();
  const evidenceValue = (entry: Evidence) => {
    switch (entry.unit) {
      case "ratio":
        return formatNumber(entry.value, { style: "percent", maximumFractionDigits: 0 });
      case "ms":
        return `${formatNumber(entry.value, { maximumFractionDigits: 1 })} ms`;
      case "per-second":
        return `${formatNumber(entry.value, { maximumFractionDigits: 1 })}/s`;
      case "cost":
      case "count":
        return formatNumber(entry.value, { maximumFractionDigits: 1 });
    }
  };
  const comparisonValue = (
    metric: ComparedMetric,
    value: number | null,
    currency: string | null,
  ) => {
    if (value === null) {
      return t("advisor.unknown");
    }
    if (metric === "success-ratio" || metric === "error-ratio" || metric === "max-utilization") {
      return formatNumber(value, { style: "percent", maximumFractionDigits: 1 });
    }
    if (metric.startsWith("cost") && currency !== null) {
      return formatNumber(value, { style: "currency", currency });
    }
    return formatNumber(value, { maximumFractionDigits: 1 });
  };
  const sloStatus = (evaluation: SloEvaluation | null) =>
    evaluation === null ? t("advisor.slo.unknown") : t(`advisor.slo.${evaluation.status}`);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-content-muted">{t("advisor.note")}</p>

      <fieldset className="flex flex-wrap items-end gap-3 rounded border border-border p-2">
        <legend className="px-1 font-medium">{t("advisor.objectives")}</legend>
        <label className="flex flex-col gap-1">
          {t("advisor.objective.p95")}
          <input
            type="number"
            min={1}
            className={FIELD}
            value={objectives.p95Ms}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value) && value > 0) {
                onObjectives({ ...objectives, p95Ms: value });
              }
            }}
          />
        </label>
        <label className="flex flex-col gap-1">
          {t("advisor.objective.availability")}
          <input
            type="number"
            min={1}
            max={100}
            className={FIELD}
            value={objectives.availabilityPercent}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value) && value > 0 && value <= 100) {
                onObjectives({ ...objectives, availabilityPercent: value });
              }
            }}
          />
        </label>
      </fieldset>

      {applied === null ? null : (
        <p role="status" className="font-medium">
          {t("advisor.applied", { label: applied })}
        </p>
      )}

      {recommendations === null ? (
        <p className="text-content-muted">{t("advisor.incomplete")}</p>
      ) : recommendations.length === 0 ? (
        <p>{t("advisor.none")}</p>
      ) : (
        <section aria-labelledby="advisor-list" className="flex flex-col gap-3">
          <h3 id="advisor-list" className="font-semibold">
            {t("advisor.recommendations")}
          </h3>
          {recommendations.map((recommendation) => {
            const experiment = experiments[recommendation.id];
            const node = nameOfNode(recommendation.nodeId);
            const titleId = `advisor-${recommendation.id}`;
            return (
              <article
                key={recommendation.id}
                aria-labelledby={titleId}
                className="flex flex-col gap-2 rounded border border-border p-3"
              >
                <h4 id={titleId} className="font-semibold">
                  <span aria-hidden="true">{SEVERITY_SYMBOL[recommendation.severity]} </span>
                  {tOr(`advisor.action.${recommendation.action}`, recommendation.action, {
                    node,
                    ...recommendation.parameters,
                  })}
                </h4>
                <p className="text-sm">
                  <span className="font-medium">
                    {t(`advisor.severity.${recommendation.severity}`)}
                  </span>
                  {" · "}
                  <span className="font-medium">{t("advisor.why")}: </span>
                  {tOr(`advisor.cause.${recommendation.cause}`, recommendation.cause, { node })}
                </p>
                <ul aria-label={t("advisor.evidence")} className="list-disc pl-5 text-sm">
                  {recommendation.evidence.map((entry) => (
                    <li key={`${entry.metric}-${entry.nodeId ?? ""}`}>
                      {tOr(`advisor.metric.${entry.metric}`, entry.metric)}
                      {entry.nodeId === undefined ? "" : ` (${nameOfNode(entry.nodeId)})`}:{" "}
                      {evidenceValue(entry)}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-content-muted">{t("advisor.evidenceSource")}</p>
                <p className="text-sm">
                  {t("advisor.risk", {
                    risk: t(`advisor.riskLevel.${recommendation.risk}`),
                    reason: tOr(
                      `advisor.risk.${recommendation.riskReason}`,
                      recommendation.riskReason,
                    ),
                  })}{" "}
                  {recommendation.addedCores > 0
                    ? t("advisor.cost.adds", { cores: formatNumber(recommendation.addedCores) })
                    : recommendation.addedCores < 0
                      ? t("advisor.cost.removes", {
                          cores: formatNumber(-recommendation.addedCores),
                        })
                      : t("advisor.cost.none")}
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={experiment?.status === "running"}
                    onClick={() => {
                      onCompare(recommendation);
                    }}
                    className="rounded border border-border bg-surface-raised px-3 py-1 font-medium disabled:opacity-50"
                  >
                    {t("advisor.compare")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onApply(recommendation);
                    }}
                    className="rounded border border-border bg-surface-raised px-3 py-1 font-medium"
                  >
                    {t("advisor.apply")}
                  </button>
                </div>

                {experiment === undefined ? null : experiment.status === "running" ? (
                  <p role="status">{t("advisor.comparing")}</p>
                ) : experiment.status === "failed" ? (
                  <p role="alert" className="text-danger">
                    {t("advisor.failed", { message: experiment.message })}
                  </p>
                ) : (
                  <ComparisonTable
                    result={experiment.result}
                    currency={experiment.currency}
                    comparisonValue={comparisonValue}
                    sloStatus={sloStatus}
                  />
                )}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}

interface ComparisonTableProps {
  readonly result: BeforeAfterResult;
  readonly currency: string | null;
  readonly comparisonValue: (
    metric: ComparedMetric,
    value: number | null,
    currency: string | null,
  ) => string;
  readonly sloStatus: (evaluation: SloEvaluation | null) => string;
}

function ComparisonTable({ result, currency, comparisonValue, sloStatus }: ComparisonTableProps) {
  const { t, tOr, formatNumber } = useI18n();
  const change = (entry: Comparison) =>
    entry.relativeChange === null
      ? "–"
      : formatNumber(entry.relativeChange, {
          style: "percent",
          maximumFractionDigits: 1,
          signDisplay: "exceptZero",
        });
  return (
    <section
      aria-label={t("advisor.result.heading", { seed: result.seed })}
      className="flex flex-col gap-2"
    >
      <h5 className="font-semibold">{t("advisor.result.heading", { seed: result.seed })}</h5>
      <p className="text-sm text-content-muted">{t("advisor.result.note")}</p>
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            <th scope="col">{t("advisor.result.col.metric")}</th>
            <th scope="col">{t("advisor.result.col.before")}</th>
            <th scope="col">{t("advisor.result.col.after")}</th>
            <th scope="col">{t("advisor.result.col.change")}</th>
            <th scope="col">{t("advisor.result.col.verdict")}</th>
          </tr>
        </thead>
        <tbody>
          {result.comparisons.map((entry) => (
            <tr key={entry.metric} className="border-t border-border">
              <th scope="row" className="font-normal">
                {tOr(`advisor.cmp.${entry.metric}`, entry.metric)}
              </th>
              <td>{comparisonValue(entry.metric, entry.before, currency)}</td>
              <td>{comparisonValue(entry.metric, entry.after, currency)}</td>
              <td>{change(entry)}</td>
              <td>
                <span aria-hidden="true">{VERDICT_SYMBOL[entry.verdict]} </span>
                {t(`advisor.verdict.${entry.verdict}`)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {result.before.objectives === null && result.after.objectives === null ? null : (
        <p className="text-sm">
          <span className="font-medium">{t("advisor.slo.heading")}: </span>
          {t("advisor.slo.status", {
            before: sloStatus(result.before.objectives),
            after: sloStatus(result.after.objectives),
          })}
        </p>
      )}
    </section>
  );
}
