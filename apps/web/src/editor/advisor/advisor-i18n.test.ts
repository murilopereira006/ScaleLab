import { DIAGNOSIS_CAUSES, RECOMMENDATION_ACTIONS, RISK_REASONS } from "@scalelab/advisor";
import { COMPARED_METRICS } from "@scalelab/application";
import { PRICE_RESOURCES } from "@scalelab/cost-estimator";
import { describe, expect, it } from "vitest";
import { en } from "../../i18n/messages.en";
import { ptBR } from "../../i18n/messages.pt-BR";

/** The figures the rules of the advisor put in their evidence. */
const EVIDENCE_METRICS = [
  "cpu-utilization",
  "arrival-rate",
  "replicas",
  "database-utilization",
  "read-share",
  "connection-utilization",
  "connection-wait",
  "published-rate",
  "worker-capacity",
  "max-retries",
  "target-utilization",
  "target-rejections",
  "nested-components",
  "cost-share",
  "utilization",
  "cost",
] as const;

/** Every code the advisor and the cost estimator can produce has a text in both languages. */
describe("texts for the codes of the advisor and the cost estimator", () => {
  const keys: readonly string[] = [
    ...DIAGNOSIS_CAUSES.map((cause) => `advisor.cause.${cause}`),
    ...RECOMMENDATION_ACTIONS.map((action) => `advisor.action.${action}`),
    ...RISK_REASONS.map((reason) => `advisor.risk.${reason}`),
    ...COMPARED_METRICS.map((metric) => `advisor.cmp.${metric}`),
    ...EVIDENCE_METRICS.map((metric) => `advisor.metric.${metric}`),
    ...PRICE_RESOURCES.map((resource) => `cost.item.${resource}`),
    "cost.item.hardware.amortization",
  ];

  it.each(keys.map((key) => [key] as const))("%s exists in English and in Portuguese", (key) => {
    expect(Object.keys(en)).toContain(key);
    expect(Object.keys(ptBR)).toContain(key);
  });
});
