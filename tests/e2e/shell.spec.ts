import { expect, test } from "@playwright/test";

test.describe("application shell", () => {
  test("renders the workspace landmarks", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("banner").getByRole("heading", { name: "ScaleLab" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Component palette" })).toBeVisible();
    await expect(page.getByRole("main", { name: "Architecture canvas" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Analysis panel" })).toBeVisible();
  });

  test("applies and remembers the selected theme", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("combobox", { name: "Theme" }).selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.reload();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("combobox", { name: "Theme" })).toHaveValue("dark");
  });

  test("follows the system color scheme by default", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});
