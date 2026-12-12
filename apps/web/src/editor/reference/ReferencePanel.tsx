import { useI18n } from "../../i18n";
import {
  FIGURE_KIND_ENTRIES,
  FULL_REFERENCE_PATH,
  REFERENCE_SECTIONS,
  type Bilingual,
} from "./reference-content";

/**
 * The mathematics behind the figures and what they leave out, inside the application: how each
 * kind of figure is to be read (measured, estimated, approximate, unavailable) and, for each model,
 * its formulas, its assumptions and its limits. The same text exists in the repository, with the
 * derivations, in `docs/mathematical-models`.
 */
export function ReferencePanel() {
  const { t, locale } = useI18n();
  const text = (value: Bilingual) => value[locale];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-content-muted">{t("reference.note")}</p>

      <section aria-labelledby="reference-kinds" className="flex flex-col gap-2">
        <h3 id="reference-kinds" className="font-semibold">
          {t("reference.kinds")}
        </h3>
        <p className="text-sm text-content-muted">{t("reference.kindsNote")}</p>
        <dl className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {FIGURE_KIND_ENTRIES.map((entry) => (
            <div
              key={entry.kind}
              className="rounded border border-border p-2"
              data-kind={entry.kind}
            >
              <dt className="font-medium">{text(entry.name)}</dt>
              <dd className="text-sm">{text(entry.meaning)}</dd>
              <dd className="mt-1 text-sm text-content-muted">
                {t("reference.examples")}: {text(entry.examples)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {REFERENCE_SECTIONS.map((section) => (
        <details key={section.id} className="rounded border border-border p-2">
          <summary className="cursor-pointer font-medium">
            {text(section.title)}
            <span className="ml-2 text-sm font-normal text-content-muted">
              (
              {text(
                FIGURE_KIND_ENTRIES.find((entry) => entry.kind === section.gives)?.name ?? {
                  en: "",
                  "pt-BR": "",
                },
              )}
              )
            </span>
          </summary>
          <div className="mt-2 flex flex-col gap-2 text-sm">
            <p>{text(section.summary)}</p>
            <section aria-label={t("reference.formulas")}>
              <h4 className="font-medium">{t("reference.formulas")}</h4>
              <ul className="list-disc pl-5 font-mono text-xs">
                {section.formulas.map((formula) => (
                  <li key={formula.en}>{text(formula)}</li>
                ))}
              </ul>
            </section>
            <section aria-label={t("reference.assumptions")}>
              <h4 className="font-medium">{t("reference.assumptions")}</h4>
              <ul className="list-disc pl-5">
                {section.assumptions.map((item) => (
                  <li key={item.en}>{text(item)}</li>
                ))}
              </ul>
            </section>
            <section aria-label={t("reference.limits")}>
              <h4 className="font-medium">{t("reference.limits")}</h4>
              <ul className="list-disc pl-5">
                {section.limits.map((item) => (
                  <li key={item.en}>{text(item)}</li>
                ))}
              </ul>
            </section>
          </div>
        </details>
      ))}

      <p className="text-sm text-content-muted">
        {t("reference.full", { path: FULL_REFERENCE_PATH })}
      </p>
    </div>
  );
}
