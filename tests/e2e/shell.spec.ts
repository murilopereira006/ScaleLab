import { expect, test } from "@playwright/test";
import { openSettings } from "./navigation";

test.describe("application shell", () => {
  test("renders the workspace landmarks", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("banner").getByRole("heading", { name: "ScaleLab" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Component palette" })).toBeVisible();
    await expect(page.getByRole("main", { name: "Architecture canvas" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Analysis panel" })).toBeVisible();
    await expect(page.getByRole("tablist", { name: "Mode" })).toBeVisible();

    // The inspector takes room only while something is selected.
    await expect(page.getByRole("complementary", { name: "Inspector" })).toBeHidden();
    await page.getByRole("button", { name: "Add Cache to the canvas" }).click();
    await page.getByRole("article", { name: /Cache 1/ }).click();
    await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
  });

  test("applies and remembers the selected theme", async ({ page }) => {
    await page.goto("/");

    await openSettings(page);

    await page.getByRole("combobox", { name: "Theme" }).selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.reload();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await openSettings(page);
    await expect(page.getByRole("combobox", { name: "Theme" })).toHaveValue("dark");
  });

  test("follows the system color scheme by default", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});
