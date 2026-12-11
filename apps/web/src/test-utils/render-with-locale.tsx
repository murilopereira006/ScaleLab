import { render, type RenderResult } from "@testing-library/react";
import type { ReactElement } from "react";
import { I18nProvider, type Locale } from "../i18n";

/** Renders a component in the given interface language. */
export function renderWithLocale(ui: ReactElement, locale: Locale): RenderResult {
  return render(<I18nProvider initialLocale={locale}>{ui}</I18nProvider>);
}
