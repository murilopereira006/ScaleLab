import { expect, test } from "@playwright/test";

/**
 * ScaleLab runs on the machine of the person who uses it and talks to no one else. This test
 * blocks every request to any host other than the one that serves the page, runs the essential
 * features, and fails if the page so much as tries to reach another host.
 */
test.describe("without the internet", () => {
  test("simulation, scenarios, advisor, costs and challenges all work, and nothing leaves the machine", async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    const ownOrigin = new URL(baseURL ?? "http://localhost").origin;
    const attempts: string[] = [];
    await context.route("**/*", async (route) => {
      const url = route.request().url();
      if (url.startsWith(ownOrigin) || url.startsWith("data:") || url.startsWith("blob:")) {
        await route.continue();
      } else {
        attempts.push(url);
        await route.abort();
      }
    });
    page.on("websocket", (socket) => {
      attempts.push(socket.url());
    });

    await page.goto("/");
    // A challenge: its start, a check that is lost, and a hint.
    await page.getByRole("tab", { name: "Learn" }).click();
    await page.getByRole("radio", { name: "Home blog" }).check();
    await page.getByRole("button", { name: "Start this challenge" }).click();
    await expect(page.getByRole("article", { name: /Blog/ })).toBeVisible();
    await page.getByRole("button", { name: "Check my solution" }).click();
    await expect(page.getByRole("region", { name: "Result of the check" })).toContainText(
      "Not yet",
      { timeout: 90_000 },
    );

    // Costs, in the price list that comes with the application.
    await page.getByRole("tab", { name: "Cost" }).click();
    await expect(page.getByRole("status").filter({ hasText: /Estimated cost for/ })).toBeVisible();

    // The Advisor, with the evidence of what it recommends.
    await page.getByRole("tab", { name: "Advisor" }).click();
    await expect(page.getByRole("article").first()).toBeVisible({ timeout: 30_000 });

    // A scenario kept and compared with the project.
    await page.getByRole("tab", { name: "Scenarios" }).click();
    await page.getByRole("textbox", { name: "Name of the copy" }).fill("Baseline");
    await page.getByRole("button", { name: "Save the project as a scenario" }).click();
    await page.getByRole("checkbox", { name: "Compare Baseline" }).check();
    await page
      .getByRole("button", { name: "Compare the project with the selected scenarios" })
      .click();
    await expect(page.getByRole("region", { name: "Scenarios side by side" })).toBeVisible({
      timeout: 90_000,
    });

    // A live simulation, with its charts and its canvas.
    await page.getByRole("tab", { name: "Simulation" }).click();
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(page.getByRole("region", { name: "Saturation and queues" })).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.getByRole("img", { name: /Animated diagram/ }).locator("canvas"),
    ).toBeVisible();

    // The reference that is part of the interface.
    await page.getByRole("tab", { name: "Reference" }).click();
    await expect(page.getByText("How sure is a figure")).toBeVisible();

    // No font, icon, script or data went to another host.
    const fontsFromOutside = await page.evaluate(() =>
      [...document.fonts].filter((face) => face.status === "error").map((face) => face.family),
    );
    expect(fontsFromOutside).toEqual([]);
    expect(attempts).toEqual([]);
  });

  test("checks a very large file in the background, refuses it with the reason, and stays usable", async ({
    page,
  }) => {
    await page.goto("/");
    // 450,000 values: more than a project file may have.
    const body = `{"values":[${new Array<string>(450_000).fill("0").join(",")}]}`;
    await page.getByLabel("Project file to import").setInputFiles({
      name: "too-many-values.scalelab.json",
      mimeType: "application/json",
      buffer: Buffer.from(body),
    });
    await expect(page.getByText(/too many values/i)).toBeVisible({ timeout: 30_000 });
    // The page answers while and after it was checked.
    await page.getByRole("tab", { name: "Learn" }).click();
    await expect(page.getByRole("heading", { name: "Templates" })).toBeVisible();
  });
});
