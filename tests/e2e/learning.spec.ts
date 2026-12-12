import { expect, test, type Page } from "@playwright/test";

const node = (page: Page, name: RegExp) => page.getByRole("article", { name });

test.describe("learning scenarios", () => {
  test("starts from a template, reads how a component is modeled and sees its systems as C4", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Learn" }).click();
    await page.getByRole("button", { name: "Start from Web, queue and worker" }).click();
    await expect(node(page, /Web front end/)).toBeVisible();
    await expect(node(page, /Worker/)).toBeVisible();

    // The inspector says how the selected component is modeled, and what its settings add up to.
    await node(page, /Web front end/).click();
    await page.getByText("How this component is modeled").click();
    await expect(page.getByText(/utilization = sum\(rate x CPU ms\)/)).toBeVisible();
    await expect(page.getByText("2 replicas x 2 cores = 4 cores in all.")).toBeVisible();

    // The systems of the template are tags the learner can see and change.
    await page.getByRole("tab", { name: "Systems" }).click();
    const systems = page.getByRole("list", { name: "Systems" });
    await expect(systems.getByRole("textbox", { name: "Name of Front end" })).toBeVisible();
    await expect(
      systems.getByRole("textbox", { name: "Name of Background processing" }),
    ).toBeVisible();

    // The context view is generated from them, and a system opens into its containers.
    await page.getByRole("tab", { name: "C4" }).click();
    await expect(page.getByRole("group", { name: /C4 context diagram/ })).toBeVisible();
    await expect(page.getByText("Users depends on Front end (1 connection)")).toBeVisible();
    await page
      .getByRole("button", { name: "Open the containers of Background processing" })
      .click();
    await expect(page.getByRole("group", { name: /C4 containers diagram/ })).toBeVisible();
    await expect(page.getByText("Zoomed on Background processing")).toBeVisible();
    await expect(page.getByText("[Container: Worker]")).toBeVisible();
    await page.getByRole("button", { name: "Show every system" }).click();
    await page.getByRole("radio", { name: "Context" }).check();
    await expect(page.getByRole("group", { name: /C4 context diagram/ })).toBeVisible();
  });

  test("plays a challenge: it is lost as it starts, and won by a change that fits the budget", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    await page.getByRole("tab", { name: "Learn" }).click();
    await page.getByRole("radio", { name: "Home blog" }).check();
    await expect(page.getByText("95th percentile latency up to 500 ms")).toBeVisible();
    await page.getByRole("button", { name: "Start this challenge" }).click();
    await expect(node(page, /Blog/)).toBeVisible();

    await page.getByRole("button", { name: "Check my solution" }).click();
    const result = page.getByRole("region", { name: "Result of the check" });
    await expect(result).toContainText("Not yet: something falls short.", { timeout: 60_000 });
    await expect(result).toContainText("not met");

    // Hints come one at a time.
    await page.getByRole("button", { name: "Show a hint" }).click();
    await expect(page.getByRole("list", { name: "Hints" }).getByRole("listitem")).toHaveCount(1);

    // The blog server is the one that runs out: a second core fits the budget.
    await node(page, /Blog/).click();
    await page.getByRole("textbox", { name: /Cores per replica/ }).fill("2");
    await expect(result).toContainText("The project changed after this check");
    await page.getByRole("button", { name: "Check my solution" }).click();
    await expect(result).toContainText("Challenge met", { timeout: 60_000 });
    await expect(result).not.toContainText("not met");
  });

  test("does not judge a project whose load was lowered", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Learn" }).click();
    await page.getByRole("radio", { name: "Home blog" }).check();
    await page.getByRole("button", { name: "Start this challenge" }).click();
    await page.getByRole("tab", { name: "Workload" }).click();
    await page.getByRole("combobox", { name: /Load shape/ }).selectOption("constant");
    await page.getByRole("tab", { name: "Learn" }).click();
    await page.getByRole("button", { name: "Check my solution" }).click();
    await expect(page.getByRole("alert")).toContainText("cannot be judged");
  });
});
