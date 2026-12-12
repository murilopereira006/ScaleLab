import { expect, test } from "@playwright/test";

test.describe("content security policy", () => {
  test("is in the page and the application runs under it, simulation included", async ({
    page,
  }) => {
    const violations: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused to/i.test(message.text())) {
        violations.push(message.text());
      }
    });
    page.on("pageerror", (error) => {
      violations.push(error.message);
    });

    await page.goto("/");
    const policy = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content");
    expect(policy).toContain("script-src 'self'");
    expect(policy).not.toContain("unsafe-eval");

    // A project that can be simulated, so that the workers and the charts run under the policy.
    await page.getByRole("tab", { name: "Learn" }).click();
    await page.getByRole("button", { name: "Start from Simple monolith" }).click();
    await page.getByRole("tab", { name: "Simulation" }).click();
    await page
      .getByRole("button", { name: /Start|Run/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: /Saturation|Utilization/ }).first()).toBeVisible(
      {
        timeout: 30_000,
      },
    );
    // The flow of requests is drawn by PixiJS on a canvas, and the charts by ECharts.
    await expect(
      page.getByRole("img", { name: /Animated diagram/ }).locator("canvas"),
    ).toBeVisible();
    await page.waitForTimeout(1500);

    expect(violations).toEqual([]);
  });
});
