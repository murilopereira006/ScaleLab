import { defineConfig, devices } from "@playwright/test";

const PREVIEW_PORT = 4173;
/** Optional: run against an installed browser (for example "chrome") instead of bundled Chromium. */
const browserChannel = process.env["E2E_BROWSER_CHANNEL"];
/** Optional: run against an application that is already being served (for example in Docker). */
const externalBaseUrl = process.env["E2E_BASE_URL"];

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: true,
  reporter: [["list"]],
  use: {
    baseURL: externalBaseUrl ?? `http://localhost:${PREVIEW_PORT}`,
    // The interface follows the browser language; tests that need another one override this.
    locale: "en-US",
    ...(browserChannel === undefined ? {} : { channel: browserChannel }),
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer:
    externalBaseUrl === undefined
      ? {
          command: `bun run build && cd apps/web && bunx vite preview --port ${PREVIEW_PORT} --strictPort`,
          url: `http://localhost:${PREVIEW_PORT}`,
          reuseExistingServer: false,
          timeout: 120_000,
        }
      : undefined,
});
