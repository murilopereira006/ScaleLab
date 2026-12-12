import { useState } from "react";
import { useI18n } from "../../i18n";

export interface TemplateView {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly goals: readonly string[];
}

export interface ObjectiveView {
  readonly id: string;
  /** What is asked, with its unit: "95th percentile latency up to 500 ms". */
  readonly label: string;
}

export interface ChallengeView {
  readonly id: string;
  readonly title: string;
  readonly story: string;
  readonly objectives: readonly ObjectiveView[];
  readonly budget: string;
  readonly hints: readonly string[];
}

export type ResultStatus = "met" | "violated" | "unknown";

export interface ResultRow {
  readonly id: string;
  readonly label: string;
  /** What the run measured, with its unit, or null when it did not measure it. */
  readonly measured: string | null;
  readonly status: ResultStatus;
}

export type ChallengeResultView =
  | { readonly kind: "running" }
  /** A heavy run is waiting for the user to accept it. */
  | { readonly kind: "heavy"; readonly requests: string; readonly events: string }
  /** The run is past the limits and is not made. */
  | {
      readonly kind: "refused";
      readonly requests: string;
      readonly events: string;
      readonly limits: readonly string[];
    }
  /** The run was stopped by a limit: it has no result and approves nothing. */
  | { readonly kind: "incomplete"; readonly message: string }
  | { readonly kind: "cancelled" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "load-changed"; readonly what: readonly string[] }
  | {
      readonly kind: "judged";
      readonly verdict: "passed" | "failed" | "unknown";
      readonly rows: readonly ResultRow[];
      /** The project changed after this check. */
      readonly isStale: boolean;
    };

interface LearnPanelProps {
  readonly templates: readonly TemplateView[];
  readonly challenges: readonly { readonly id: string; readonly title: string }[];
  readonly selected: ChallengeView | null;
  readonly result: ChallengeResultView | null;
  readonly onStartTemplate: (id: string) => void;
  readonly onSelectChallenge: (id: string) => void;
  readonly onStartChallenge: (id: string) => void;
  readonly onCheck: () => void;
  readonly onConfirmHeavy: () => void;
  readonly onCancel: () => void;
}

const BUTTON = "rounded border border-border px-2 py-1 disabled:opacity-50";
const STATUS_SYMBOL: Readonly<Record<ResultStatus, string>> = {
  met: "✓",
  violated: "✗",
  unknown: "?",
};

export function LearnPanel({
  templates,
  challenges,
  selected,
  result,
  onStartTemplate,
  onSelectChallenge,
  onStartChallenge,
  onCheck,
  onConfirmHeavy,
  onCancel,
}: LearnPanelProps) {
  const { t } = useI18n();
  // How many hints are open, per challenge: they are shown one at a time, gentlest first.
  const [opened, setOpened] = useState<Readonly<Record<string, number>>>({});
  const hintsOpen = selected === null ? 0 : (opened[selected.id] ?? 0);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section aria-labelledby="learn-templates" className="flex flex-col gap-2">
        <h3 id="learn-templates" className="font-semibold">
          {t("learn.templates")}
        </h3>
        <p className="text-sm text-content-muted">{t("learn.templatesNote")}</p>
        <ul className="flex flex-col gap-3">
          {templates.map((template) => (
            <li key={template.id} className="flex flex-col gap-1 rounded border border-border p-2">
              <span className="font-medium">{template.title}</span>
              <span className="text-sm">{template.summary}</span>
              <ul className="list-disc pl-5 text-sm text-content-muted">
                {template.goals.map((goal) => (
                  <li key={goal}>{goal}</li>
                ))}
              </ul>
              <div>
                <button
                  type="button"
                  className={BUTTON}
                  onClick={() => {
                    onStartTemplate(template.id);
                  }}
                >
                  {t("learn.startTemplate", { title: template.title })}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="learn-challenges" className="flex flex-col gap-2">
        <h3 id="learn-challenges" className="font-semibold">
          {t("learn.challenges")}
        </h3>
        <p className="text-sm text-content-muted">{t("learn.challengesNote")}</p>
        <div role="radiogroup" aria-label={t("learn.challenges")} className="flex flex-wrap gap-2">
          {challenges.map((challenge) => (
            <label
              key={challenge.id}
              className="flex items-center gap-1 rounded border border-border px-2 py-1 has-[:checked]:font-semibold"
            >
              <input
                type="radio"
                name="challenge"
                checked={selected?.id === challenge.id}
                onChange={() => {
                  onSelectChallenge(challenge.id);
                }}
              />
              {challenge.title}
            </label>
          ))}
        </div>

        {selected === null ? (
          <p className="text-content-muted">{t("learn.pick")}</p>
        ) : (
          <div className="flex flex-col gap-2" aria-label={selected.title} role="group">
            <p>{selected.story}</p>
            <h4 className="font-medium">{t("learn.goals")}</h4>
            <ul className="list-disc pl-5 text-sm">
              {selected.objectives.map((objective) => (
                <li key={objective.id}>{objective.label}</li>
              ))}
              <li>{selected.budget}</li>
            </ul>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={BUTTON}
                onClick={() => {
                  onStartChallenge(selected.id);
                }}
              >
                {t("learn.startChallenge")}
              </button>
              <button
                type="button"
                className={BUTTON}
                disabled={result?.kind === "running"}
                onClick={onCheck}
              >
                {t("learn.check")}
              </button>
              <button
                type="button"
                className={BUTTON}
                disabled={hintsOpen >= selected.hints.length}
                onClick={() => {
                  setOpened((current) => ({ ...current, [selected.id]: hintsOpen + 1 }));
                }}
              >
                {t("learn.hint")}
              </button>
            </div>
            {hintsOpen === 0 ? null : (
              <ol aria-label={t("learn.hints")} className="list-decimal pl-5 text-sm">
                {selected.hints.slice(0, hintsOpen).map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ol>
            )}
            <ResultView result={result} onConfirmHeavy={onConfirmHeavy} onCancel={onCancel} />
          </div>
        )}
      </section>
    </div>
  );
}

interface ResultViewProps {
  readonly result: ChallengeResultView | null;
  readonly onConfirmHeavy: () => void;
  readonly onCancel: () => void;
}

function ResultView({ result, onConfirmHeavy, onCancel }: ResultViewProps) {
  const { t } = useI18n();
  if (result === null) {
    return null;
  }
  switch (result.kind) {
    case "running":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status">{t("learn.running")}</p>
          <button type="button" className={BUTTON} onClick={onCancel}>
            {t("learn.cancel")}
          </button>
        </div>
      );
    case "heavy":
      return (
        <div role="alert" className="flex flex-col gap-2 rounded border border-warning p-2">
          <p>{t("learn.heavy", { requests: result.requests, events: result.events })}</p>
          <div>
            <button type="button" className={BUTTON} onClick={onConfirmHeavy}>
              {t("learn.runAnyway")}
            </button>
          </div>
        </div>
      );
    case "refused":
      return (
        <p role="alert">
          {t("learn.refused", {
            requests: result.requests,
            events: result.events,
            limits: result.limits.join(", "),
          })}
        </p>
      );
    case "incomplete":
      return <p role="alert">{t("learn.incomplete", { message: result.message })}</p>;
    case "cancelled":
      return <p role="status">{t("learn.cancelled")}</p>;
    case "failed":
      return <p role="alert">{t("learn.runFailed", { message: result.message })}</p>;
    case "load-changed":
      return <p role="alert">{t("learn.loadChanged", { what: result.what.join(", ") })}</p>;
    case "judged":
      return (
        <section aria-label={t("learn.result")} className="flex flex-col gap-1">
          <p role="status" className="font-semibold">
            {t(`learn.verdict.${result.verdict}`)}
          </p>
          <ul className="text-sm">
            {result.rows.map((row) => (
              <li key={row.id}>
                <span aria-hidden="true">{STATUS_SYMBOL[row.status]} </span>
                {row.label}: {row.measured ?? t("learn.notMeasured")} (
                {t(`learn.status.${row.status}`)})
              </li>
            ))}
          </ul>
          {result.isStale ? <p className="text-sm text-content-muted">{t("learn.stale")}</p> : null}
        </section>
      );
  }
}
