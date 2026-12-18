import { expect, test } from "@playwright/test";
import { openPanel, openProjectMenu, openSettings } from "./navigation";

test.describe("interface language", () => {
  test("follows an English browser by default", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("complementary", { name: "Component palette" })).toBeVisible();
  });

  test.describe("with a Brazilian Portuguese browser", () => {
    test.use({ locale: "pt-BR" });

    test("starts in Portuguese, including names given to new components", async ({ page }) => {
      await page.goto("/");

      await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
      await expect(
        page.getByRole("complementary", { name: "Paleta de componentes" }),
      ).toBeVisible();
      await expect(page.getByRole("main", { name: "Canvas da arquitetura" })).toBeVisible();

      await page.getByRole("button", { name: "Adicionar Servidor de aplicação ao canvas" }).click();
      await expect(
        page.getByRole("article", { name: "Servidor de aplicação 1, Servidor de aplicação" }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Aumentar zoom" })).toBeVisible();
    });

    test("explains problems in Portuguese", async ({ page }) => {
      await page.goto("/");

      await openPanel(page, "validation", "pt-BR");
      await expect(page.getByText(/Crie uma carga de trabalho/)).toBeVisible();

      await openProjectMenu(page, "pt-BR");

      await page.getByLabel("Arquivo de projeto a importar").setInputFiles({
        name: "quebrado.json",
        mimeType: "application/json",
        buffer: Buffer.from("{ isto não é json"),
      });
      await expect(page.getByRole("alert").first()).toContainText(
        "O arquivo não é um JSON válido.",
      );
    });

    test("lets the user switch to English and remembers the choice over the browser language", async ({
      page,
    }) => {
      await page.goto("/");
      await openSettings(page, "pt-BR");
      await expect(page.getByRole("combobox", { name: "Idioma" })).toHaveValue("pt-BR");

      await openSettings(page, "pt-BR");

      await page.getByRole("combobox", { name: "Idioma" }).selectOption("en");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(page.getByRole("complementary", { name: "Component palette" })).toBeVisible();

      await page.reload();

      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await openSettings(page);
      await expect(page.getByRole("combobox", { name: "Language" })).toHaveValue("en");
    });
  });
});
