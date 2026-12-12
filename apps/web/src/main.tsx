import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { I18nProvider } from "./i18n";
import "./index.css";
import { applyMotionPreference, readMotionPreference } from "./motion";
import { applyTheme, doesSystemPreferDark, readThemePreference, resolveTheme } from "./theme";

// Applied before the first render to avoid a flash of the wrong theme.
applyTheme(resolveTheme(readThemePreference(), doesSystemPreferDark()));

applyMotionPreference(readMotionPreference());

const rootElement = document.getElementById("root");
if (rootElement === null) {
  throw new Error('Root element "#root" was not found in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
);
