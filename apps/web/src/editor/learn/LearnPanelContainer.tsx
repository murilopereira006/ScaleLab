import type { ProjectDraft } from "@scalelab/application";
import { instantiateTemplate } from "@scalelab/application";
import {
  CHALLENGES,
  FREE_TEMPLATES,
  startChallenge,
  type Challenge,
  type ChallengeEvaluation,
} from "@scalelab/education";
import { SLO_UNITS, listObjectives, type SloEvaluation, type SloMetric } from "@scalelab/domain";
import { useRef, useState } from "react";
import { useI18n } from "../../i18n";
import type { MessageKey } from "../../i18n/message-types";
import { requestReplaceProject } from "../confirmations/delete-confirmations";
import { createRunClient, type RunClient } from "../../simulation/run/run-client";
import { selectDraft, selectReplaceDraft, useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { judgeChallenge } from "./judge-challenge";
import {
  LearnPanel,
  type ChallengeResultView,
  type ChallengeView,
  type ResultRow,
  type TemplateView,
} from "./LearnPanel";

type Outcome =
  | { readonly kind: "running" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "load-changed"; readonly what: readonly string[] }
  | {
      readonly kind: "judged";
      readonly evaluation: ChallengeEvaluation;
      /** The project that was judged: a different one makes the result stale. */
      readonly draft: ProjectDraft;
    };

export function LearnPanelContainer() {
  const i18n = useI18n();
  const { t, locale, formatNumber } = i18n;
  const draft = useDocumentStore(selectDraft);
  const replaceDraft = useDocumentStore(selectReplaceDraft);
  const selectedId = useUiStore((state) => state.learnChallengeId);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const client = useRef<RunClient | null>(null);

  const challenge = CHALLENGES.find((entry) => entry.id === selectedId);

  const objectiveLabel = (metric: SloMetric, target: number): string => {
    const unit = SLO_UNITS[metric];
    const value =
      unit === "ratio"
        ? formatNumber(target, { style: "percent", maximumFractionDigits: 2 })
        : unit === "ms"
          ? `${formatNumber(target)} ms`
          : formatNumber(target, { maximumFractionDigits: 2 });
    return t(`learn.metric.${metric}`, { value });
  };
  const measuredLabel = (metric: SloMetric, measured: number): string => {
    const unit = SLO_UNITS[metric];
    return unit === "ratio"
      ? formatNumber(measured, { style: "percent", maximumFractionDigits: 2 })
      : unit === "ms"
        ? `${formatNumber(measured, { maximumFractionDigits: 0 })} ms`
        : formatNumber(measured, { maximumFractionDigits: 2 });
  };
  const money = (amount: number, currency: string) =>
    formatNumber(amount, { style: "currency", currency });

  const templates: readonly TemplateView[] = FREE_TEMPLATES.map((template) => ({
    id: template.id,
    title: template.title[locale],
    summary: template.summary[locale],
    goals: template.learningGoals.map((goal) => goal[locale]),
  }));

  const view = (entry: Challenge): ChallengeView => ({
    id: entry.id,
    title: entry.title[locale],
    story: entry.story[locale],
    objectives: listObjectives(entry.objectives).map((objective) => ({
      id: objective.id,
      label: objectiveLabel(objective.metric, objective.target),
    })),
    budget: t("learn.budget", { amount: money(entry.budget.limit, entry.budget.currency) }),
    hints: entry.hints.map((hint) => hint[locale]),
  });

  const rowsOf = (entry: Challenge, evaluation: ChallengeEvaluation): readonly ResultRow[] => {
    const flatten = (item: SloEvaluation): readonly SloEvaluation[] =>
      item.parts === undefined ? [item] : item.parts.flatMap(flatten);
    return [
      ...flatten(evaluation.objectives).map((item): ResultRow => ({
        id: item.id,
        label:
          item.metric === undefined || item.target === undefined
            ? item.name
            : objectiveLabel(item.metric, item.target),
        measured:
          item.metric === undefined || item.measured === undefined
            ? null
            : measuredLabel(item.metric, item.measured),
        status: item.status,
      })),
      {
        id: "budget",
        label: t("learn.budget", {
          amount: money(entry.budget.limit, entry.budget.currency),
        }),
        measured:
          evaluation.budget.spent === null
            ? null
            : money(evaluation.budget.spent, evaluation.budget.currency),
        status: evaluation.budget.status,
      },
    ];
  };

  const result = ((): ChallengeResultView | null => {
    if (outcome === null || challenge === undefined) {
      return null;
    }
    if (outcome.kind === "judged") {
      return {
        kind: "judged",
        verdict: outcome.evaluation.verdict,
        rows: rowsOf(challenge, outcome.evaluation),
        isStale: outcome.draft !== draft,
      };
    }
    return outcome;
  })();

  const check = () => {
    if (challenge === undefined) {
      return;
    }
    client.current ??= createRunClient();
    const runs = client.current;
    setOutcome({ kind: "running" });
    const judged = draft;
    judgeChallenge(challenge, judged, {
      run: (input, options) => runs.run(input, options),
    })
      .then((judgement) => {
        setOutcome(
          judgement.kind === "judged"
            ? { kind: "judged", evaluation: judgement.evaluation, draft: judged }
            : {
                kind: "load-changed",
                what: judgement.changes.map((change) =>
                  t(`learn.change.${change}` satisfies MessageKey),
                ),
              },
        );
      })
      .catch((error: unknown) => {
        setOutcome({
          kind: "failed",
          message: error instanceof Error ? error.message : String(error),
        });
      });
  };

  const replaceWith = (next: ProjectDraft) => {
    requestReplaceProject({
      title: t("learn.replace.title"),
      message: t("learn.replace.message"),
      confirmLabel: t("learn.replace.confirm"),
      replace: () => {
        replaceDraft(next);
        useUiStore.getState().clearSelection();
        useUiStore.getState().selectRequestClass(null);
        setOutcome(null);
      },
    });
  };

  return (
    <LearnPanel
      templates={templates}
      challenges={CHALLENGES.map((entry) => ({ id: entry.id, title: entry.title[locale] }))}
      selected={challenge === undefined ? null : view(challenge)}
      result={result}
      onStartTemplate={(id) => {
        const template = FREE_TEMPLATES.find((entry) => entry.id === id);
        if (template !== undefined) {
          replaceWith(instantiateTemplate(template, locale));
        }
      }}
      onSelectChallenge={(id) => {
        useUiStore.getState().selectLearnChallenge(id);
        setOutcome(null);
      }}
      onStartChallenge={(id) => {
        const entry = CHALLENGES.find((candidate) => candidate.id === id);
        if (entry !== undefined) {
          replaceWith(startChallenge(entry, locale));
        }
      }}
      onCheck={check}
    />
  );
}
