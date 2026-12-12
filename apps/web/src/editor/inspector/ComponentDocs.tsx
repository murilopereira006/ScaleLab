import { useI18n } from "../../i18n";
import { docKeysOf, factsOf, isDocumentedComponentType } from "./component-docs";

interface ComponentDocsProps {
  readonly componentType: string;
  readonly config: Readonly<Record<string, unknown>>;
}

/**
 * What the selected component stands for in the simulation: how it is modeled, the formulas it
 * uses, what its current settings add up to, and what the model leaves out. The same text is
 * there for every component of the type, and it is written for someone learning the subject.
 */
export function ComponentDocs({ componentType, config }: ComponentDocsProps) {
  const { t, tOr, formatNumber } = useI18n();
  if (!isDocumentedComponentType(componentType)) {
    return null;
  }
  const keys = docKeysOf(componentType);
  const facts = factsOf(componentType, config);

  return (
    <details className="rounded border border-border p-2">
      <summary className="cursor-pointer font-medium">{t("docs.title")}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <p>{t(keys.how)}</p>
        {facts.length === 0 ? null : (
          <section aria-label={t("docs.facts")}>
            <h4 className="font-medium">{t("docs.facts")}</h4>
            <ul className="list-disc pl-5">
              {facts.map((fact) => (
                <li key={fact.key}>
                  {tOr(
                    fact.key,
                    fact.key,
                    Object.fromEntries(
                      Object.entries(fact.values).map(([name, value]) => [
                        name,
                        formatNumber(value, {
                          maximumFractionDigits: name === "share" ? 4 : 2,
                          ...(name === "share" ? { style: "percent" } : {}),
                        }),
                      ]),
                    ),
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section aria-label={t("docs.formulas")}>
          <h4 className="font-medium">{t("docs.formulas")}</h4>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-surface-raised p-2 text-xs">
            {t(keys.formulas)}
          </pre>
        </section>
        <section aria-label={t("docs.limits")}>
          <h4 className="font-medium">{t("docs.limits")}</h4>
          <p>{t(keys.limits)}</p>
        </section>
      </div>
    </details>
  );
}
