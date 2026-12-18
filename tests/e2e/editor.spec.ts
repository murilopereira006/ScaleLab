import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { openPanel, openProjectMenu, openSettings } from "./navigation";

async function addComponents(page: Page, ...names: string[]) {
  for (const name of names) {
    await page.getByRole("button", { name: `Add ${name} to the canvas` }).click();
  }
  await page.getByRole("button", { name: "Fit View" }).click();
  // Fitting the view is animated by React Flow; wait for the nodes to settle.
  await page.waitForTimeout(500);
}

const node = (page: Page, name: RegExp) => page.getByRole("article", { name });

function handle(page: Page, nodeName: RegExp, portId: string): Locator {
  return node(page, nodeName).locator(`.react-flow__handle[data-handleid="${portId}"]`);
}

async function connect(page: Page, from: Locator, to: Locator) {
  const source = await from.boundingBox();
  const target = await to.boundingBox();
  if (source === null || target === null) {
    throw new Error("The ports to connect are not visible");
  }
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
  await page.mouse.up();
}

async function dragNode(page: Page, target: Locator, deltaX: number, deltaY: number) {
  const box = await target.boundingBox();
  if (box === null) {
    throw new Error("The node to drag is not visible");
  }
  await page.mouse.move(box.x + 20, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 20 + deltaX, box.y + 10 + deltaY, { steps: 10 });
  await page.mouse.up();
}

async function waitUntilSaved(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();
}

test.describe("architecture editor", () => {
  test("nests components in a physical server by dropping them and takes them out by dragging", async ({
    page,
  }) => {
    await page.goto("/");
    await addComponents(page, "Physical server");
    const host = page.locator(".react-flow__node-host");
    const palette = page.locator('[data-component-type="cache"]');
    await palette.scrollIntoViewIfNeeded();
    await palette.dragTo(host, { targetPosition: { x: 200, y: 150 } });
    await expect(page.getByRole("region", { name: /1 nested component/ })).toBeVisible();

    // Drag the component to the left until its center is clearly outside the server.
    const hostBox = await host.boundingBox();
    const cacheBox = await node(page, /Cache 1/).boundingBox();
    if (hostBox === null || cacheBox === null) {
      throw new Error("The server and the component must be visible");
    }
    await dragNode(page, node(page, /Cache 1/), -(cacheBox.x - hostBox.x + cacheBox.width), 0);

    await expect(page.getByRole("region", { name: /0 nested components/ })).toBeVisible();
  });

  test("accepts compatible connections and explains why an incompatible one is refused", async ({
    page,
  }) => {
    await page.goto("/");
    await addComponents(page, "Traffic generator", "Application server", "Cache");

    await connect(
      page,
      handle(page, /Traffic generator 1/, "requests"),
      handle(page, /Application server 1/, "requests"),
    );
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);

    await connect(
      page,
      handle(page, /Application server 1/, "downstream-requests"),
      handle(page, /Cache 1/, "lookups"),
    );
    await expect(page.getByRole("alert")).toContainText("Connect ports of the same kind");
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  });

  test("edits settings from the generated form and undoes them from the keyboard and the toolbar", async ({
    page,
  }) => {
    await page.goto("/");
    await addComponents(page, "Cache");
    await node(page, /Cache 1/).click();

    const ttl = page.getByRole("textbox", { name: "TTL (ms)" });
    await ttl.fill("1234");
    await ttl.blur();
    await expect(ttl).toHaveValue("1234");

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(ttl).toHaveValue("300000");

    await page.getByRole("button", { name: "Redo" }).click();
    await expect(ttl).toHaveValue("1234");

    await page.locator(".react-flow__pane").click({ position: { x: 5, y: 5 } });
    await node(page, /Cache 1/).click();
    await page.keyboard.press("Control+z");
    await expect(page.getByRole("textbox", { name: "TTL (ms)" })).toHaveValue("300000");
  });

  test("keeps the project after the page is reloaded", async ({ page }) => {
    await page.goto("/");
    await addComponents(page, "Cache", "Worker");
    await waitUntilSaved(page);

    await page.reload();

    await expect(node(page, /Cache 1/)).toBeVisible();
    await expect(node(page, /Worker 1/)).toBeVisible();
  });

  test("confirms before deleting a component and can cancel", async ({ page }) => {
    await page.goto("/");
    await addComponents(page, "Cache");
    await node(page, /Cache 1/).click();

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    await expect(node(page, /Cache 1/)).toBeVisible();

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(node(page, /Cache 1/)).toHaveCount(0);
  });

  test("exports a complete project and imports it back after starting a new one", async ({
    page,
  }) => {
    await page.goto("/");
    await addComponents(page, "Traffic generator", "Application server");
    await connect(
      page,
      handle(page, /Traffic generator 1/, "requests"),
      handle(page, /Application server 1/, "requests"),
    );
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);

    await page.getByRole("button", { name: "Add request class" }).click();
    await page
      .getByRole("combobox", { name: "Add a step on" })
      .selectOption("application-server-1");
    await page.getByRole("button", { name: "Add step" }).click();
    await openPanel(page, "traffic");
    await page.getByRole("button", { name: "Create workload" }).click();
    await openPanel(page, "validation");
    await expect(page.getByText("No problems found")).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await openProjectMenu(page);
    await page.getByRole("button", { name: "Export" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("untitled-project.scalelab.json");
    const downloadedPath = await download.path();
    const exported = await readFile(downloadedPath, "utf8");
    expect(JSON.parse(exported)).toMatchObject({ schemaVersion: 4 });

    await openProjectMenu(page);

    await page.getByRole("button", { name: "New project" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete project" }).click();
    await expect(node(page, /Application server 1/)).toHaveCount(0);

    await openProjectMenu(page);

    await page.getByLabel("Project file to import").setInputFiles({
      name: "untitled-project.scalelab.json",
      mimeType: "application/json",
      buffer: Buffer.from(exported),
    });
    await expect(node(page, /Application server 1/)).toBeVisible();
    await expect(node(page, /Traffic generator 1/)).toBeVisible();
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  });

  test("rejects a file that is not a project without touching the current one", async ({
    page,
  }) => {
    await page.goto("/");
    await addComponents(page, "Cache");

    await openProjectMenu(page);

    await page.getByLabel("Project file to import").setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{ definitely not json"),
    });

    await expect(page.getByRole("alert").first()).toContainText("not valid JSON");
    await expect(node(page, /Cache 1/)).toBeVisible();
  });

  test("lists what a new project still needs in the validation tab", async ({ page }) => {
    await page.goto("/");

    await openPanel(page, "validation");

    await expect(page.getByText(/Add at least one request class/)).toBeVisible();
    await expect(page.getByText(/Create a workload/)).toBeVisible();
  });

  test("colors only the text that names the type of each port, and the same for input and output", async ({
    page,
  }) => {
    await page.goto("/");
    await openSettings(page);
    await page.getByLabel("Theme").selectOption("dark");
    await addComponents(page, "Application server");
    const kind = (name: string) =>
      page
        .getByRole("article", { name: /Application server 1/ })
        .locator(`[data-port-kind="${name}"]`)
        .first();
    const color = (locator: Locator) =>
      locator.evaluate((element) => getComputedStyle(element).color);

    expect(await color(kind("request"))).toBe("rgb(96, 165, 250)");
    expect(await color(kind("sql"))).toBe("rgb(192, 132, 252)");
    expect(await color(kind("cache"))).toBe("rgb(52, 211, 153)");
    expect(await color(kind("message"))).toBe("rgb(251, 191, 36)");
    // The text of the port name keeps the color of the text of the component.
    const label = page
      .getByRole("article", { name: /Application server 1/ })
      .getByRole("listitem")
      .first();
    expect(await color(label)).not.toBe("rgb(96, 165, 250)");
    // The wording is still there, for those who do not see the color.
    await expect(kind("request")).toHaveText("(request)");
  });
});
