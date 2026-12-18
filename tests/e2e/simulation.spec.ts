import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { openPanel, openProjectMenu, openSettings } from "./navigation";

async function addComponents(page: Page, ...names: string[]) {
  for (const name of names) {
    await page.getByRole("button", { name: `Add ${name} to the canvas` }).click();
  }
  await page.getByRole("button", { name: "Fit View" }).click();
  // Fitting the view is animated by React Flow; wait for the nodes to settle.
  await page.waitForTimeout(500);
}

/** A complete project: clients calling an application server through one request class. */
export async function buildRunnableProject(page: Page) {
  await page.goto("/");
  await addComponents(page, "Traffic generator", "Application server");
  const from = page
    .getByRole("article", { name: /Traffic generator 1/ })
    .locator('.react-flow__handle[data-handleid="requests"]');
  const to = page
    .getByRole("article", { name: /Application server 1/ })
    .locator('.react-flow__handle[data-handleid="requests"]');
  const source = await from.boundingBox();
  const target = await to.boundingBox();
  if (source === null || target === null) {
    throw new Error("The ports to connect are not visible");
  }
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);

  await page.getByRole("button", { name: "Add request class" }).click();
  await page.getByRole("combobox", { name: "Add a step on" }).selectOption("application-server-1");
  await page.getByRole("button", { name: "Add step" }).click();
  await openPanel(page, "traffic");
  await page.getByRole("button", { name: "Create workload" }).click();
  await openPanel(page, "validation");
  await expect(page.getByText("No problems found")).toBeVisible();
}

/** A complete project with a database behind the server, so that a cache has a place to stand. */
async function buildProjectWithDatabase(page: Page) {
  await page.goto("/");
  await addComponents(page, "Traffic generator", "Application server", "SQL database");
  const connectPorts = async (
    fromNode: RegExp,
    fromPort: string,
    toNode: RegExp,
    toPort: string,
  ) => {
    const from = page
      .getByRole("article", { name: fromNode })
      .locator(`.react-flow__handle[data-handleid="${fromPort}"]`);
    const to = page
      .getByRole("article", { name: toNode })
      .locator(`.react-flow__handle[data-handleid="${toPort}"]`);
    const source = await from.boundingBox();
    const target = await to.boundingBox();
    if (source === null || target === null) {
      throw new Error("The ports to connect are not visible");
    }
    await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await connectPorts(/Traffic generator 1/, "requests", /Application server 1/, "requests");
  await connectPorts(/Application server 1/, "queries", /SQL database 1/, "queries");
  await expect(page.locator(".react-flow__edge")).toHaveCount(2);

  await page.getByRole("button", { name: "Add request class" }).click();
  for (const node of ["application-server-1", "sql-database-1"]) {
    await page.getByRole("combobox", { name: "Add a step on" }).selectOption(node);
    await page.getByRole("button", { name: "Add step" }).click();
  }
  await openPanel(page, "traffic");
  await page.getByRole("button", { name: "Create workload" }).click();
  await openPanel(page, "validation");
  await expect(page.getByText("No problems found")).toBeVisible();
}

/** Sets every property with one of these names, at any depth, to the value given. */
function overwrite(value: unknown, changes: Readonly<Record<string, number>>): void {
  if (Array.isArray(value)) {
    value.forEach((item: unknown) => {
      overwrite(item, changes);
    });
  } else if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      const change = changes[key];
      if (change === undefined) {
        overwrite(record[key], changes);
      } else {
        record[key] = change;
      }
    }
  }
}

/**
 * Exports the project on screen, makes its server too small for the load and imports it again,
 * so that the node is busy and gets simulated request by request.
 */
async function overloadProject(page: Page) {
  const downloadPromise = page.waitForEvent("download");
  await openProjectMenu(page);
  await page.getByRole("button", { name: "Export" }).click();
  const download = await downloadPromise;
  const exported: unknown = JSON.parse(await readFile(await download.path(), "utf8"));
  overwrite(exported, { requestsPerSecond: 400, coresPerReplica: 1, cpuTimeMs: 8 });
  await openProjectMenu(page);
  await page.getByLabel("Project file to import").setInputFiles({
    name: "busy.scalelab.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exported)),
  });
  await page.getByRole("alertdialog").getByRole("button", { name: "Replace project" }).click();
  await expect(page.getByRole("article", { name: /Application server 1/ })).toBeVisible();
}

test.describe("live simulation", () => {
  test("runs the project and draws charts in virtual time with units, labeled as simulated", async ({
    page,
  }) => {
    await buildRunnableProject(page);
    await openPanel(page, "run");

    await expect(page.getByText(/not measurements of a real system/)).toBeVisible();
    await page.getByRole("button", { name: "Run simulation" }).click();

    await expect(page.getByRole("status").filter({ hasText: "Running" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Throughput (requests/s)" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mean latency (ms)" })).toBeVisible();
    const chart = page.getByRole("img", { name: /Line chart of Throughput/ });
    await expect(chart).toBeVisible();
    await expect(chart.locator("canvas")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /step [2-9]/ })).toBeVisible();
  });

  test("shows the interface in Brazilian Portuguese", async ({ page }) => {
    await buildRunnableProject(page);
    await openSettings(page);
    await page.getByLabel("Language").selectOption("pt-BR");
    await openPanel(page, "run", "pt-BR");
    await page.getByRole("button", { name: "Executar simulação" }).click();

    await expect(page.getByRole("heading", { name: "Vazão (requisições/s)" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Em execução" })).toBeVisible();
  });

  test("animates sampled request particles on a canvas", async ({ page }) => {
    await buildRunnableProject(page);
    await openPanel(page, "run");
    await page.getByRole("button", { name: "Run simulation" }).click();

    const diagram = page.getByRole("img", { name: /Animated diagram/ });
    await expect(diagram.locator("canvas")).toBeVisible();
    await expect(page.getByText(/dots shown; each stands for about/)).toBeVisible();
    await expect(page.getByText(/[1-9]\d* dots shown/)).toBeVisible();
  });

  test("shows no particles and lists the flow as text when the system asks for reduced motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await buildRunnableProject(page);
    await openPanel(page, "run");
    await page.getByRole("button", { name: "Run simulation" }).click();

    await expect(
      page.getByText(/animation is off because your system asks for reduced motion/),
    ).toBeVisible();
    await expect(page.getByRole("img", { name: /Animated diagram/ })).toHaveCount(0);
    await expect(page.getByText(/→ .*: \d+(\.\d+)? requests\/s/).first()).toBeVisible();
  });

  test("shows each component with its utilization, status in words and queue", async ({ page }) => {
    await buildRunnableProject(page);
    await openPanel(page, "run");
    await page.getByRole("button", { name: "Run simulation" }).click();

    const heatmap = page.getByRole("region", { name: "Saturation and queues" });
    const tile = heatmap.getByRole("listitem").filter({ hasText: "Application server 1" });
    await expect(tile).toBeVisible();
    await expect(tile).toContainText(/Idle|OK|High|Saturated/);
    await expect(tile).toContainText(/Queue: [\d.]+ calls/);
    await expect(tile).toContainText(/estimated|simulated/);
  });

  test("shows the path of a sampled request with the time of each call once a node is busy", async ({
    page,
  }) => {
    await buildRunnableProject(page);
    await overloadProject(page);
    await openPanel(page, "run");
    await page.getByRole("button", { name: "Run simulation" }).click();

    const traces = page.getByRole("region", { name: "Request traces" });
    await expect(traces.getByText(/Simulated traces of a sample/)).toBeVisible();
    const table = traces.getByRole("table", { name: /Time of each call/ });
    await expect(table).toBeVisible({ timeout: 20_000 });
    await expect(table.getByRole("columnheader", { name: "Duration (ms)" })).toBeVisible();
    await expect(table.getByRole("row").nth(1)).toContainText("Application server 1");
  });

  test("pauses, resumes and changes the speed of the playback", async ({ page }) => {
    test.setTimeout(90_000);
    await buildRunnableProject(page);
    await openPanel(page, "run");
    await page.getByRole("button", { name: "Run simulation" }).click();
    const progress = page.getByRole("progressbar", { name: "Progress of the simulation" });
    await expect(page.getByRole("status").filter({ hasText: "Running" })).toBeVisible();

    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Paused" })).toBeVisible();
    const pausedAt = await progress.getAttribute("aria-valuetext");
    await page.waitForTimeout(700);
    expect(await progress.getAttribute("aria-valuetext")).toBe(pausedAt);

    await page.getByRole("combobox", { name: "Speed" }).selectOption({ label: "Maximum" });
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Finished" })).toBeVisible({
      timeout: 60_000,
    });
    await expect(progress).toHaveAttribute("aria-valuetext", /^60 s of 60 s/);
  });

  test("takes a component down, brings it back and scales it while the simulation runs", async ({
    page,
  }) => {
    await buildRunnableProject(page);
    await openPanel(page, "run");
    // Slow, so that the run is still going on while the changes are made.
    await page.getByRole("combobox", { name: "Speed" }).selectOption({ label: "0.25×" });
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Running" })).toBeVisible();
    const interventions = page.getByRole("region", { name: "Timeline" });

    await page.getByRole("combobox", { name: "Component to take down" }).selectOption({
      label: "Application server 1",
    });
    await page.getByRole("button", { name: "Take down" }).click();
    await expect(interventions.getByRole("listitem").first()).toContainText(
      /Application server 1 failed at [\d.]+ s/,
    );
    // The component is drawn down on the canvas too, until it is brought back.
    const server = page.getByRole("article", { name: /Application server 1/ });
    await expect(server.getByText("Down", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Bring back" }).click();
    await expect(server.getByText("Down", { exact: true })).toBeHidden();
    await expect(interventions.getByRole("listitem").nth(1)).toContainText(/recovered at/);

    await page.getByRole("spinbutton", { name: "Replicas" }).fill("3");
    await page.getByRole("button", { name: "Scale" }).click();
    await expect(interventions.getByRole("listitem").nth(2)).toContainText(/scaled to 3 replicas/);
    await expect(
      page.getByText("Only application servers and workers have replicas to scale."),
    ).toBeVisible();
  });

  test("shows a component that went down and came back, in words and in the event log", async ({
    page,
  }) => {
    await buildRunnableProject(page);
    await overloadProject(page);
    await openPanel(page, "run");
    await page.getByRole("combobox", { name: "Speed" }).selectOption({ label: "0.25×" });
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Running" })).toBeVisible();

    await page.getByRole("button", { name: "Take down" }).click();
    const failures = page.getByRole("region", { name: "Failures and recovery" });
    await expect(failures).toContainText(/Application server 1 is down since [\d.]+ s/);
    const tile = page
      .getByRole("region", { name: "Saturation and queues" })
      .getByRole("listitem")
      .filter({ hasText: "Application server 1" });
    await expect(tile).toContainText("Down");

    await page.getByRole("button", { name: "Bring back" }).click();
    await expect(failures).toContainText(/Application server 1 was down from [\d.]+ s to [\d.]+ s/);
    await expect(failures.getByText(/not output of a real system/)).toBeVisible();
    await expect(failures.getByRole("list", { name: "Event log (synthetic)" })).toContainText(
      "node.failed",
      { timeout: 20_000 },
    );
  });

  test("describes the diagram in text, tied to the canvas, and announces the state on request", async ({
    page,
  }) => {
    await buildRunnableProject(page);
    await openPanel(page, "run");
    await page.getByRole("button", { name: "Run simulation" }).click();

    const diagram = page.getByRole("img", { name: /Animated diagram/ });
    await expect(diagram.locator("canvas")).toBeVisible();
    const describedBy = await diagram.getAttribute("aria-describedby");
    const description = page.locator(`[id="${describedBy ?? ""}"]`);
    await expect(description).toContainText(/At [\d.]+ s of virtual time: 2 components/);
    await expect(description).toContainText(/Application server 1: .*queue [\d.]+ calls/);

    await page.getByRole("button", { name: "Announce the current state" }).click();
    await expect(description.getByRole("status")).toContainText(/2 components/);
  });

  test("shows what the engine spent on the run, in a panel that starts closed", async ({
    page,
  }) => {
    await buildRunnableProject(page);
    await overloadProject(page);
    await openPanel(page, "run");
    await page.getByRole("button", { name: "Run simulation" }).click();

    const panel = page.locator("details", { hasText: "Engine diagnostics (for development)" });
    await expect(panel).not.toHaveAttribute("open", "");
    await panel.getByText("Engine diagnostics (for development)").click();

    await expect(panel.getByText(/version \d/)).toBeVisible();
    await expect(panel.getByText(/Time computing/)).toBeVisible();
    await expect(
      panel.getByText(/[1-9][\d,]* events, [\d,]+ events per second of computing/),
    ).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      panel.getByText(/MB of JavaScript heap|not reported by this browser/),
    ).toBeVisible();
  });

  test("adds a cache in front of the database while the simulation runs", async ({ page }) => {
    await buildProjectWithDatabase(page);
    const componentsOfTheProject = await page.locator(".react-flow__node").count();
    await openPanel(page, "run");
    await page.getByRole("combobox", { name: "Speed" }).selectOption({ label: "0.25×" });
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Running" })).toBeVisible();

    const cache = page.getByRole("group", { name: "Add a cache" });
    await expect(cache.getByText(/starts empty and fills as requests miss it/)).toBeVisible();
    await expect(cache.getByRole("combobox", { name: "Where" })).toContainText(
      "In front of SQL database 1, called by Application server 1",
    );
    await cache.getByRole("spinbutton", { name: "Memory (MB)" }).fill("16");
    await cache.getByRole("button", { name: "Add the cache" }).click();

    const timeline = page.getByRole("region", { name: "Timeline" });
    await expect(timeline.getByRole("listitem").first()).toContainText(
      /Cache added live added in front of SQL database 1 at [\d.]+ s/,
    );
    // The place is used: the form has nothing left to offer.
    await expect(cache.getByText(/every such place already has one/)).toBeVisible();
    // The cache is a component of the run from the next step on.
    const tiles = page.getByRole("region", { name: "Saturation and queues" });
    await expect(tiles.getByRole("listitem").filter({ hasText: "Cache added live" })).toBeVisible({
      timeout: 20_000,
    });
    // The diagram says it was added during the run, and the project was not changed by it.
    await expect(
      page.getByText(/Added during the run \(not in the project\): Cache added live/),
    ).toBeVisible();
    await expect(page.locator(".react-flow__node")).toHaveCount(componentsOfTheProject);
  });

  test("offers no cache where nothing stands behind the server", async ({ page }) => {
    await buildRunnableProject(page);
    await openPanel(page, "run");
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(
      page
        .getByRole("group", { name: "Add a cache" })
        .getByText(/No request class calls a component/),
    ).toBeVisible();
  });

  test("runs the interventions saved in the project file, from the start", async ({ page }) => {
    await buildRunnableProject(page);
    const downloadPromise = page.waitForEvent("download");
    await openProjectMenu(page);
    await page.getByRole("button", { name: "Export" }).click();
    const download = await downloadPromise;
    const exported = JSON.parse(await readFile(await download.path(), "utf8")) as {
      scenario: { interventions: unknown[] };
    };
    exported.scenario.interventions = [
      {
        id: "saved-failure",
        atVirtualTimeMs: 2000,
        action: { kind: "fail-node", nodeId: "application-server-1" },
      },
    ];
    await openProjectMenu(page);
    await page.getByLabel("Project file to import").setInputFiles({
      name: "saved.scalelab.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(exported)),
    });
    await page.getByRole("alertdialog").getByRole("button", { name: "Replace project" }).click();
    await openPanel(page, "run");
    await page.getByRole("button", { name: "Run simulation" }).click();

    const timeline = page.getByRole("region", { name: "Timeline" });
    await expect(timeline.getByRole("listitem").first()).toContainText(
      "Application server 1 failed at 2 s",
    );
    await expect(page.getByRole("region", { name: "Failures and recovery" })).toContainText(
      /Application server 1 is down since 2 s/,
    );
  });

  test("estimates the cost of the project by component and by resource, with its prices' source", async ({
    page,
  }) => {
    await buildProjectWithDatabase(page);
    await openPanel(page, "cost");

    await expect(page.getByText(/not a bill and not a quote/)).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: /Estimated cost for 730 hours: \$/ }),
    ).toBeVisible();
    const byComponent = page.getByRole("region", { name: "Cost by component" });
    await expect(byComponent.getByRole("row").nth(1)).toContainText("Application server 1");
    await expect(page.getByRole("region", { name: "Cost by resource" })).toContainText("Cores");

    await page.getByRole("combobox", { name: "Price catalog" }).selectOption("homelab");
    await expect(page.getByText(/Catalog Homelab/)).toBeVisible();
    await expect(page.getByRole("region", { name: "Cost by resource" })).toContainText(
      "Electricity",
    );
  });

  test("keeps the cost assumptions with the project and exports them", async ({ page }) => {
    await buildProjectWithDatabase(page);
    await openPanel(page, "cost");
    await page.getByRole("textbox", { name: /Period of the estimate/ }).fill("100");
    await expect(
      page.getByRole("status").filter({ hasText: /Estimated cost for 100 hours: \$/ }),
    ).toBeVisible();

    // Prices come with their source and the day they were checked.
    await page.getByRole("combobox", { name: "Price catalog" }).selectOption("aws-us-east-1");
    const prices = page.getByRole("region", { name: "Prices used in us-east-1" });
    await expect(prices).toContainText("0.04048 USD / core-hour");
    await expect(prices.getByRole("link").first()).toHaveAttribute(
      "href",
      /^https:\/\/pricing\.us-east-1\.amazonaws\.com\//,
    );

    await expect(page.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();
    await page.reload();
    await openPanel(page, "cost");
    await expect(page.getByRole("textbox", { name: /Period of the estimate/ })).toHaveValue("100");

    const downloadPromise = page.waitForEvent("download");
    await openProjectMenu(page);
    await page.getByRole("button", { name: "Export" }).click();
    const exported = await readFile(await (await downloadPromise).path(), "utf8");
    expect(JSON.parse(exported)).toMatchObject({
      costSettings: { catalogId: "aws-us-east-1", assumptions: { hours: 100 } },
    });
  });

  test("advises on an overloaded project, compares before and after and applies the change", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await buildRunnableProject(page);
    await overloadProject(page);
    await openPanel(page, "advisor");

    const card = page.getByRole("region", { name: "Recommendations" }).getByRole("article").first();
    await expect(
      card.getByRole("heading", { name: /Add replicas to Application server 1: from 1 to \d+/ }),
    ).toBeVisible();
    await expect(card.getByText(/Use of the cores \(Application server 1\): \d+%/)).toBeVisible();
    await expect(card.getByText(/Risk: low/)).toBeVisible();

    await card.getByRole("button", { name: "Compare before and after" }).click();
    const comparison = card.getByRole("region", {
      name: /Before and after, with seed \d+ and the same workload/,
    });
    await expect(comparison).toBeVisible({ timeout: 60_000 });
    await expect(comparison.getByRole("row").nth(1)).toContainText("Requests answered");
    await expect(comparison).toContainText(/Better|Worse|Same|Unknown/);

    await card.getByRole("button", { name: "Apply" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Applied: Add replicas." }),
    ).toBeVisible();
    // The change went through the editor: it can be undone.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(
      page.getByRole("article").filter({ hasText: "Application server 1" }).first(),
    ).toBeVisible();
  });

  test("saves a scenario, compares it with the project and opens it back", async ({ page }) => {
    test.setTimeout(90_000);
    await buildRunnableProject(page);
    await openPanel(page, "scenarios");
    await expect(page.getByText("No scenarios yet.")).toBeVisible();

    await page.getByRole("textbox", { name: "Name of the copy" }).fill("Baseline");
    await page.getByRole("button", { name: "Save the project as a scenario" }).click();
    const list = page.getByRole("list", { name: "Saved scenarios" });
    await expect(list.getByText("Baseline", { exact: true })).toBeVisible();

    await page.getByRole("checkbox", { name: "Compare Baseline" }).check();
    await page
      .getByRole("button", { name: "Compare the project with the selected scenarios" })
      .click();
    const result = page.getByRole("region", { name: "Scenarios side by side" });
    await expect(result).toBeVisible({ timeout: 60_000 });
    await expect(result.getByRole("columnheader", { name: /Current project/ })).toBeVisible();
    await expect(result.getByRole("columnheader", { name: /Baseline/ })).toBeVisible();
    // The same project, so the same seed and load: nothing to warn about.
    await expect(result.getByText(/do not share the same seed and load/)).toHaveCount(0);

    // The scenario survives a reload of the page.
    await expect(page.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();
    await page.reload();
    await openPanel(page, "scenarios");
    await expect(
      page.getByRole("list", { name: "Saved scenarios" }).getByText("Baseline", { exact: true }),
    ).toBeVisible();

    // The scenario travels with the project file: export, start over, import.
    const downloadPromise = page.waitForEvent("download");
    await openProjectMenu(page);
    await page.getByRole("button", { name: "Export" }).click();
    const exported = await readFile(await (await downloadPromise).path(), "utf8");
    expect(JSON.parse(exported)).toMatchObject({ scenarios: [{ name: "Baseline" }] });
    await openProjectMenu(page);
    await page.getByRole("button", { name: "New project" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete project" }).click();
    await expect(page.getByText("No scenarios yet.")).toBeVisible();
    await openProjectMenu(page);
    await page.getByLabel("Project file to import").setInputFiles({
      name: "project.scalelab.json",
      mimeType: "application/json",
      buffer: Buffer.from(exported),
    });
    await expect(
      page.getByRole("list", { name: "Saved scenarios" }).getByText("Baseline", { exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Delete Baseline" }).click();
    await expect(page.getByText("No scenarios yet.")).toBeVisible();
  });
});
