import type { Page } from "@playwright/test";

/**
 * How the tests get around the interface: three modes in the bar, the dock of each mode under the
 * canvas, and the menus of the bar. Kept in one place so a test says where it goes, not how.
 */
export type Locale = "en" | "pt-BR";
export type Mode = "build" | "simulate" | "challenge";
export type Panel =
  | "traffic"
  | "estimate"
  | "cost"
  | "systems"
  | "validation"
  | "run"
  | "scenarios"
  | "advisor"
  | "challenges";
export type Sheet = "reference" | "c4";

const LABELS = {
  en: {
    mode: { build: "Build", simulate: "Simulate", challenge: "Challenges" },
    panel: {
      traffic: "Traffic",
      estimate: "Estimate",
      cost: "Cost",
      systems: "Systems (C4)",
      validation: /^Validation/,
      run: "Run",
      scenarios: "Scenarios",
      advisor: "Advisor",
      challenges: "Challenges",
    },
    dock: "Analysis sections",
    projectMenu: /^Project:/,
    settings: "Settings",
    help: "Help",
    sheet: { reference: "Reference", c4: "View as C4 diagram" },
  },
  "pt-BR": {
    mode: { build: "Construir", simulate: "Simular", challenge: "Desafios" },
    panel: {
      traffic: "Tráfego",
      estimate: "Estimativa",
      cost: "Custo",
      systems: "Sistemas (C4)",
      validation: /^Validação/,
      run: "Execução",
      scenarios: "Cenários",
      advisor: "Consultor",
      challenges: "Desafios",
    },
    dock: "Seções de análise",
    projectMenu: /^Projeto:/,
    settings: "Configurações",
    help: "Ajuda",
    sheet: { reference: "Referência", c4: "Ver como diagrama C4" },
  },
} as const;

const MODE_OF_PANEL: Readonly<Record<Panel, Mode>> = {
  traffic: "build",
  estimate: "build",
  cost: "build",
  systems: "build",
  validation: "build",
  run: "simulate",
  scenarios: "simulate",
  advisor: "simulate",
  challenges: "challenge",
};

export async function switchMode(page: Page, mode: Mode, locale: Locale = "en"): Promise<void> {
  await page
    .getByRole("tablist", { name: locale === "en" ? "Mode" : "Modo" })
    .getByRole("tab", { name: LABELS[locale].mode[mode] })
    .click();
}

/** Opens a section of the dock, in the mode it belongs to. */
export async function openPanel(page: Page, panel: Panel, locale: Locale = "en"): Promise<void> {
  await switchMode(page, MODE_OF_PANEL[panel], locale);
  await page
    .getByRole("tablist", { name: LABELS[locale].dock })
    .getByRole("tab", { name: LABELS[locale].panel[panel] })
    .click();
}

export async function openProjectMenu(page: Page, locale: Locale = "en"): Promise<void> {
  const trigger = page.getByRole("button", { name: LABELS[locale].projectMenu });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await trigger.click();
  }
}

export async function openSettings(page: Page, locale: Locale = "en"): Promise<void> {
  const trigger = page.getByRole("button", { name: LABELS[locale].settings, exact: true });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await trigger.click();
  }
}

/** Opens reference material from the menus of the bar: the reference, or the C4 view. */
export async function openSheet(page: Page, sheet: Sheet, locale: Locale = "en"): Promise<void> {
  if (sheet === "c4") {
    await openProjectMenu(page, locale);
  } else {
    await page.getByRole("button", { name: LABELS[locale].help, exact: true }).click();
  }
  await page.getByRole("button", { name: LABELS[locale].sheet[sheet] }).click();
}
