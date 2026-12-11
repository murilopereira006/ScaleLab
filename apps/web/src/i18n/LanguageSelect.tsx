import { useId } from "react";
import { LOCALES, type Locale } from "./i18n.types";
import { isLocale } from "./locale";
import { useI18n } from "./useI18n";

export function LanguageSelect() {
  const { locale, setLocale, t } = useI18n();
  const selectId = useId();

  return (
    <div className="flex items-center gap-2 text-sm">
      <label htmlFor={selectId} className="text-content-muted">
        {t("language.label")}
      </label>
      <select
        id={selectId}
        value={locale}
        onChange={(event) => {
          const { value } = event.target;
          if (isLocale(value)) {
            setLocale(value);
          }
        }}
        className="rounded-sm border border-border bg-surface px-2 py-1 text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {LOCALES.map((option: Locale) => (
          <option key={option} value={option} lang={option}>
            {t(`language.option.${option}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
