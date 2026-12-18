import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  openPanel,
  openSettings,
  openSheet,
  switchMode,
  type Panel,
  type Sheet,
} from "./navigation";

/** The rules of WCAG 2.2 level A and AA that a machine can check. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function violationsOf(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? "?"}): ${violation.nodes
        .slice(0, 3)
        .map((node) => node.target.join(" "))
        .join(" | ")}`,
  );
}

/** Every section of every mode's dock, and the sheets the menus of the bar open. */
const PANELS = [
  "traffic",
  "estimate",
  "cost",
  "systems",
  "validation",
  "run",
  "scenarios",
  "advisor",
  "challenges",
] as const satisfies readonly Panel[];
const SHEETS = ["c4", "reference"] as const satisfies readonly Sheet[];

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`accessibility, ${colorScheme} theme`, () => {
    test.use({ colorScheme });

    test("the editor and every tab of the panel have no violation of WCAG 2.2 AA", async ({
      page,
    }) => {
      // Every section of the three modes and both sheets: a dozen full checks.
      test.setTimeout(120_000);
      await page.goto("/");
      await openPanel(page, "challenges");
      await page.getByRole("button", { name: "Start from Web, queue and worker" }).click();
      await expect(page.getByRole("article", { name: /Web front end/ })).toBeVisible();

      const found: Record<string, string[]> = { editor: await violationsOf(page) };
      for (const panel of PANELS) {
        await openPanel(page, panel);
        found[panel] = await violationsOf(page);
      }
      for (const sheet of SHEETS) {
        await openSheet(page, sheet);
        found[sheet] = await violationsOf(page);
        await page.getByRole("button", { name: "Close" }).click();
      }
      await switchMode(page, "build");
      await page.getByRole("article", { name: /Web front end/ }).click();
      found["inspector"] = await violationsOf(page);

      expect(
        Object.fromEntries(Object.entries(found).filter(([, list]) => list.length > 0)),
      ).toEqual({});
    });
  });
}

test.describe("keyboard", () => {
  test("connects two components and places one on a server without dragging", async ({ page }) => {
    await page.goto("/");
    for (const name of ["Application server", "SQL database", "Physical server"]) {
      await page.getByRole("button", { name: `Add ${name} to the canvas` }).click();
    }

    await page.getByRole("article", { name: /Application server 1/ }).click();
    await page
      .getByRole("combobox", { name: "Connect from" })
      .selectOption({ label: "Queries (SQL query)" });
    await page
      .getByRole("combobox", { name: "To component" })
      .selectOption({ label: "SQL database 1" });
    await page.getByRole("button", { name: "Connect" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Connected to SQL database 1." }),
    ).toBeVisible();
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);

    // The same rules as the canvas: a request cannot go into a SQL port.
    await page
      .getByRole("combobox", { name: "Connect from" })
      .selectOption({ label: "Downstream requests (request)" });
    await page.getByRole("button", { name: "Connect" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /./ }).first()).toBeVisible();
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);

    await page
      .getByRole("combobox", { name: "Runs on" })
      .selectOption({ label: "Physical server 1" });
    await expect(page.getByRole("region", { name: /1 nested component/ })).toBeVisible();
  });
});

test.describe("accessibility, Brazilian Portuguese", () => {
  test.use({ locale: "pt-BR" });

  test("the editor and the learning panel have no violation of WCAG 2.2 AA", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/");
    await openPanel(page, "challenges", "pt-BR");
    await page.getByRole("button", { name: "Começar de Web, fila e worker" }).click();
    const found: Record<string, string[]> = { editor: await violationsOf(page) };
    for (const panel of ["systems", "cost", "scenarios"] as const) {
      await openPanel(page, panel, "pt-BR");
      found[panel] = await violationsOf(page);
    }
    await openSheet(page, "c4", "pt-BR");
    found["c4"] = await violationsOf(page);
    expect(Object.fromEntries(Object.entries(found).filter(([, list]) => list.length > 0))).toEqual(
      {},
    );
  });
});

for (const [name, size] of [
  ["a phone", { width: 375, height: 812 }],
  ["a tablet", { width: 768, height: 1024 }],
] as const) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport: size });

    test("has no violation of WCAG 2.2 AA and does not scroll the page sideways", async ({
      page,
    }) => {
      await page.goto("/");
      await openPanel(page, "challenges");
      await page.getByRole("button", { name: "Start from Simple monolith" }).click();
      expect(await violationsOf(page)).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}

test.describe("keyboard shortcuts", () => {
  test("are listed with ? and work from the keyboard", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Add Cache to the canvas" }).click();
    await page.getByRole("button", { name: "Add Cache to the canvas" }).click();
    await expect(page.getByRole("article")).toHaveCount(2);

    // Focus on the page, not in a field.
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+d");
    await expect(page.getByRole("article")).toHaveCount(4);

    await page.keyboard.press("Control+z");
    await expect(page.getByRole("article")).toHaveCount(2);

    await page.keyboard.press("?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Duplicate the selected components");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("ends every transition and animation at once when the system asks for less motion", async ({
    page,
  }) => {
    await page.goto("/");
    const duration = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.transition = "opacity 5s";
      document.body.append(probe);
      const value = getComputedStyle(probe).transitionDuration;
      probe.remove();
      return value;
    });
    expect(duration).toBe("1e-05s");
  });

  test("lets the user allow motion again, and keeps the choice", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    await page.getByRole("combobox", { name: "Motion" }).selectOption("allow");
    const duration = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.transition = "opacity 5s";
      document.body.append(probe);
      const value = getComputedStyle(probe).transitionDuration;
      probe.remove();
      return value;
    });
    expect(duration).toBe("5s");
    await page.reload();
    await openSettings(page);
    await expect(page.getByRole("combobox", { name: "Motion" })).toHaveValue("allow");
  });

  test("lets the user ask for less motion when the system does not", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    await openSettings(page);
    await page.getByRole("combobox", { name: "Motion" }).selectOption("reduce");
    const duration = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.transition = "opacity 5s";
      document.body.append(probe);
      const value = getComputedStyle(probe).transitionDuration;
      probe.remove();
      return value;
    });
    expect(duration).toBe("1e-05s");
  });
});
