import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { arch, cpus, platform, release, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createAddNodeCommand,
  createAddEdgeCommand,
  createEmptyProjectDraft,
  exportProjectFile,
  type ProjectDraft,
} from "@scalelab/application";
import { createMvpComponentRegistry } from "@scalelab/component-catalog";
import { chromium, type Page } from "@playwright/test";

/**
 * Measures the architecture canvas of the built application in a real browser, with diagrams of
 * growing size: how long a project takes to appear, how smooth panning and dragging are, how
 * much time the page spends in tasks that block it, and how much memory it holds. Build the
 * application first (`bun run build`), then run `bun tests/benchmarks/canvas.bench.ts`; add
 * `--write` to record the report in docs/benchmarks/web-canvas.md. Every number is measured by
 * this script on the machine that runs it, headless, and says nothing about other machines.
 */
const SIZES = [10, 100, 300, 500] as const;
const RUNS = 3;
const PORT = 4180;
const REPORT_PATH = new URL("../../docs/benchmarks/web-canvas.md", import.meta.url);
const INTERACTION_MS = 2000;

const registry = createMvpComponentRegistry();
const found = registry.get("application-server" as never);
if (found === undefined) {
  throw new Error("The application server is not in the catalog.");
}
const definition = found;

/** A client and a binary tree of application servers: `size` components in all. */
function buildDraft(size: number): ProjectDraft {
  const servers = size - 1;
  let draft = createEmptyProjectDraft(`Canvas ${String(size)}`);
  const columns = Math.ceil(Math.sqrt(servers));
  for (let index = 0; index < servers; index += 1) {
    draft = createAddNodeCommand({
      definition,
      position: { x: (index % columns) * 280, y: Math.floor(index / columns) * 200 },
    }).apply(draft);
  }
  const ids = draft.architecture.nodes.map((node) => node.id);
  for (let index = 1; index < servers; index += 1) {
    const parent = ids[Math.floor((index - 1) / 2)];
    const child = ids[index];
    if (parent === undefined || child === undefined) {
      continue;
    }
    draft = createAddEdgeCommand({
      sourceNodeId: parent,
      sourcePortId: "downstream-requests",
      targetNodeId: child,
      targetPortId: "requests",
      portKind: "request",
    }).apply(draft);
  }
  const first = ids[0];
  const clientDefinition = registry.get("traffic-generator" as never);
  if (first === undefined || clientDefinition === undefined) {
    throw new Error("The diagram has nothing to simulate.");
  }
  draft = createAddNodeCommand({ definition: clientDefinition, position: { x: -300, y: 0 } }).apply(
    draft,
  );
  const client = draft.architecture.nodes.at(-1);
  if (client === undefined) {
    throw new Error("The client was not added.");
  }
  draft = createAddEdgeCommand({
    sourceNodeId: client.id,
    sourcePortId: "requests",
    targetNodeId: first,
    targetPortId: "requests",
    portKind: "request",
  }).apply(draft);
  return {
    ...draft,
    requestClasses: [
      {
        id: "page" as never,
        name: "Page",
        clientTimeoutMs: 1000,
        steps: [{ nodeId: first, cpuTimeMs: 1, diskIops: 0, connectionHoldTimeMs: 0 }],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 10 },
      durationMs: 10_000,
      classMix: [{ requestClassId: "page" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
  };
}

interface Sample {
  readonly appearMs: number;
  readonly panFps: number;
  readonly panWorstFrameMs: number;
  readonly dragFps: number;
  readonly longTaskMs: number;
  readonly heapMb: number | null;
}

async function frames(page: Page, action: () => Promise<void>) {
  await page.evaluate(() => {
    const state = { times: [] as number[], stop: false };
    (window as unknown as { __frames: typeof state }).__frames = state;
    const tick = (time: number) => {
      state.times.push(time);
      if (!state.stop) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  });
  await action();
  return page.evaluate(() => {
    const state = (window as unknown as { __frames: { times: number[]; stop: boolean } }).__frames;
    state.stop = true;
    const gaps = state.times.slice(1).map((time, index) => time - (state.times[index] ?? time));
    const total = (state.times.at(-1) ?? 0) - (state.times[0] ?? 0);
    return { fps: total > 0 ? (gaps.length / total) * 1000 : 0, worst: Math.max(0, ...gaps) };
  });
}

async function measureOnce(page: Page, file: string): Promise<Sample> {
  await page.goto(`http://localhost:${String(PORT)}/`);
  await page.evaluate(() => {
    (window as unknown as { __longTaskMs: number }).__longTaskMs = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        (window as unknown as { __longTaskMs: number }).__longTaskMs += entry.duration;
      }
    }).observe({ entryTypes: ["longtask"] });
  });
  const started = Date.now();
  await page.getByLabel(/Project file to import/).setInputFiles(file);
  await page.waitForFunction(
    (expected) => document.querySelectorAll(".react-flow__node").length >= expected,
    1,
    { timeout: 120_000 },
  );
  const appearMs = Date.now() - started;
  await page.getByRole("button", { name: "Fit View" }).click();
  await page.waitForTimeout(600);

  const pane = page.locator(".react-flow__pane");
  const box = await pane.boundingBox();
  if (box === null) {
    throw new Error("The canvas is not visible.");
  }
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  const pan = await frames(page, async () => {
    await page.mouse.move(centerX, centerY);
    await page.mouse.down();
    const steps = 60;
    for (let step = 1; step <= steps; step += 1) {
      await page.mouse.move(centerX + step * 3, centerY + step * 2);
      await page.waitForTimeout(INTERACTION_MS / steps);
    }
    await page.mouse.up();
  });

  const target = page.locator(".react-flow__node").first();
  const nodeBox = await target.boundingBox();
  let dragFps = 0;
  if (nodeBox !== null) {
    const drag = await frames(page, async () => {
      await page.mouse.move(nodeBox.x + 10, nodeBox.y + 10);
      await page.mouse.down();
      const steps = 60;
      for (let step = 1; step <= steps; step += 1) {
        await page.mouse.move(nodeBox.x + 10 + step * 2, nodeBox.y + 10 + step * 2);
        await page.waitForTimeout(INTERACTION_MS / steps);
      }
      await page.mouse.up();
    });
    dragFps = drag.fps;
  }

  const extra = await page.evaluate(() => ({
    longTaskMs: (window as unknown as { __longTaskMs: number }).__longTaskMs,
    heap: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
      ?.usedJSHeapSize,
  }));
  return {
    appearMs,
    panFps: pan.fps,
    panWorstFrameMs: pan.worst,
    dragFps,
    longTaskMs: extra.longTaskMs,
    heapMb: extra.heap === undefined ? null : extra.heap / (1024 * 1024),
  };
}

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

async function startPreview(): Promise<ChildProcess> {
  const server = spawn("bunx", ["vite", "preview", "--port", String(PORT), "--strictPort"], {
    cwd: fileURLToPath(new URL("../../apps/web", import.meta.url)),
    stdio: "ignore",
  });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://localhost:${String(PORT)}/`);
      if (response.ok) {
        return server;
      }
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  server.kill();
  throw new Error("The preview server did not start.");
}

const folder = mkdtempSync(join(tmpdir(), "scalelab-canvas-"));
const server = await startPreview();
const browser = await chromium.launch({
  channel: process.env["E2E_BROWSER_CHANNEL"] ?? "chromium",
});
const rows: { size: number; sample: Record<keyof Sample, number | null> }[] = [];
try {
  for (const size of SIZES) {
    const file = join(folder, `canvas-${String(size)}.scalelab.json`);
    writeFileSync(file, exportProjectFile(buildDraft(size), registry, new Date(0)));
    const samples: Sample[] = [];
    for (let run = 0; run < RUNS; run += 1) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: "en-US",
      });
      const page = await context.newPage();
      samples.push(await measureOnce(page, file));
      await context.close();
    }
    const pick = (key: keyof Sample): number | null => {
      const values = samples.map((sample) => sample[key]).filter((v): v is number => v !== null);
      return values.length === 0 ? null : median(values);
    };
    rows.push({
      size,
      sample: {
        appearMs: pick("appearMs"),
        panFps: pick("panFps"),
        panWorstFrameMs: pick("panWorstFrameMs"),
        dragFps: pick("dragFps"),
        longTaskMs: pick("longTaskMs"),
        heapMb: pick("heapMb"),
      },
    });
    process.stdout.write(`${String(size)} components done\n`);
  }
} finally {
  await browser.close();
  server.kill();
}

const fmt = (value: number | null, digits = 0) => (value === null ? "n/a" : value.toFixed(digits));
const table = [
  "| Components | Time to appear (ms) | Pan (frames/s) | Worst pan frame (ms) | Drag a node (frames/s) | Blocked by long tasks (ms) | JS heap (MB) |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  ...rows.map(
    ({ size, sample }) =>
      `| ${String(size)} | ${fmt(sample.appearMs)} | ${fmt(sample.panFps, 1)} | ${fmt(sample.panWorstFrameMs)} | ${fmt(sample.dragFps, 1)} | ${fmt(sample.longTaskMs)} | ${fmt(sample.heapMb, 1)} |`,
  ),
].join("\n");
process.stdout.write(`\n${table}\n`);

if (process.argv.includes("--write")) {
  const machine = `${cpus()[0]?.model ?? "unknown CPU"} (${String(cpus().length)} threads), ${(totalmem() / 1024 ** 3).toFixed(1)} GiB of memory, ${platform()} ${release()} ${arch()}`;
  writeFileSync(
    REPORT_PATH,
    `# Architecture canvas benchmark\n\nGenerated by \`bun tests/benchmarks/canvas.bench.ts --write\` on ${new Date().toISOString().slice(0, 10)}. Machine: ${machine}. Browser: headless Chrome. Each figure is the median of ${String(RUNS)} runs in a fresh browser context; a diagram is a client calling a binary tree of application servers (n components in all) imported from a project file. Panning and dragging last ${String(INTERACTION_MS / 1000)} s each with 60 mouse moves.\n\n${table}\n`,
  );
}
