import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";
import { applyTheme, doesSystemPreferDark, readThemePreference, resolveTheme } from "./theme";

// Applied before the first render to avoid a flash of the wrong theme.
applyTheme(resolveTheme(readThemePreference(), doesSystemPreferDark()));

const rootElement = document.getElementById("root");
if (rootElement === null) {
  throw new Error('Root element "#root" was not found in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
