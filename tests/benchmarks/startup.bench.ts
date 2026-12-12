import { readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { extname, join, resolve } from "node:path";
import { chromium } from "@playwright/test";

/**
 * Measures how long the built application takes to show the editor, with the network and the
 * processor slowed down to what a modest phone has, for one or more builds of it. Usage:
 * `bun tests/benchmarks/startup.bench.ts label=path/to/dist [label=path/to/dist ...] [--write]`.
 * The first build is the baseline the others are compared with. With `--write` the report goes to
 * docs/benchmarks/web-startup.md. Every number is measured here, headless, on this machine.
 */
const RUNS = 7;
const CPU_SLOWDOWN = 4;
/** Slow 4G, as Chrome's own throttling profile defines it. */
const NETWORK = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
const REPORT_PATH = new URL("../../docs/benchmarks/web-startup.md", import.meta.url);

const MIME: Readonly<Record<string, string>> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

const builds = process.argv
  .slice(2)
  .filter((argument) => argument.includes("="))
  .map((argument) => {
    const [label = "", path = ""] = argument.split("=");
    return { label, root: resolve(path) };
  });
if (builds.length === 0) {
  throw new Error("Give at least one build: label=path/to/dist");
}

/** A static server for one build: every path that is not a file gives the page. */
function serve(root: string): Promise<{ port: number; stop: () => void }> {
  return new Promise((resolveServer) => {
    const server = createServer((request, response) => {
      const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
      let file = join(root, pathname === "/" ? "index.html" : pathname);
      try {
        statSync(file);
      } catch {
        file = join(root, "index.html");
      }
      response.writeHead(200, {
        "content-type": MIME[extname(file)] ?? "application/octet-stream",
      });
      response.end(readFileSync(file));
    });
    server.listen(0, () => {
      const address = server.address();
      resolveServer({
        port: typeof address === "object" && address !== null ? address.port : 0,
        stop: () => {
          server.close();
        },
      });
    });
  });
}

interface Sample {
  readonly toEditorMs: number;
  readonly scriptKb: number;
  readonly scriptRequests: number;
}

const browser = await chromium.launch({
  channel: process.env["E2E_BROWSER_CHANNEL"] ?? "chromium",
});
const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

const results: { label: string; toEditorMs: number; scriptKb: number; scriptRequests: number }[] =
  [];
for (const build of builds) {
  const server = await serve(build.root);
  const samples: Sample[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    const context = await browser.newContext({ locale: "en-US" });
    const page = await context.newPage();
    const client = await context.newCDPSession(page);
    await client.send("Network.enable");
    await client.send("Network.emulateNetworkConditions", NETWORK);
    await client.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
    const scriptUrls = new Map<string, string>();
    let scriptBytes = 0;
    let scriptRequests = 0;
    client.on("Network.requestWillBeSent", (event) => {
      if (event.request.url.endsWith(".js")) {
        scriptUrls.set(event.requestId, event.request.url);
      }
    });
    client.on("Network.loadingFinished", (event) => {
      if (scriptUrls.has(event.requestId)) {
        scriptRequests += 1;
        scriptBytes += event.encodedDataLength;
      }
    });
    const started = Date.now();
    await page.goto(`http://localhost:${String(server.port)}/`, { waitUntil: "commit" });
    await page
      .getByRole("button", { name: "Add Cache to the canvas" })
      .waitFor({ timeout: 120_000 });
    await page.locator(".react-flow__renderer").waitFor({ timeout: 120_000 });
    const toEditorMs = Date.now() - started;
    samples.push({ toEditorMs, scriptKb: scriptBytes / 1024, scriptRequests });
    await context.close();
  }
  server.stop();
  results.push({
    label: build.label,
    toEditorMs: median(samples.map((sample) => sample.toEditorMs)),
    scriptKb: median(samples.map((sample) => sample.scriptKb)),
    scriptRequests: median(samples.map((sample) => sample.scriptRequests)),
  });
  process.stdout.write(`${build.label} done\n`);
}
await browser.close();

const baseline = results[0];
const table = [
  "| Build | Time until the editor is usable (ms) | JavaScript downloaded before that (kB, as served) | JavaScript files |",
  "| --- | --- | --- | --- |",
  ...results.map(
    (row) =>
      `| ${row.label} | ${row.toEditorMs.toFixed(0)}${baseline !== undefined && row !== baseline ? ` (${(((row.toEditorMs - baseline.toEditorMs) / baseline.toEditorMs) * 100).toFixed(0)}%)` : ""} | ${row.scriptKb.toFixed(0)} | ${String(row.scriptRequests)} |`,
  ),
].join("\n");
process.stdout.write(`\n${table}\n`);

if (process.argv.includes("--write")) {
  const machine = `${cpus()[0]?.model ?? "unknown CPU"} (${String(cpus().length)} threads), ${(totalmem() / 1024 ** 3).toFixed(1)} GiB of memory, ${platform()} ${release()} ${arch()}`;
  writeFileSync(
    REPORT_PATH,
    `# Startup benchmark\n\nGenerated by \`bun tests/benchmarks/startup.bench.ts --write\` on ${new Date().toISOString().slice(0, 10)}. Machine: ${machine}. Browser: headless Chrome, with the processor slowed ${String(CPU_SLOWDOWN)} times and the network at Slow 4G (1.6 Mbit/s, 150 ms), no cache. Each figure is the median of ${String(RUNS)} runs in a fresh context. "Usable" is when the palette and the canvas are on screen. The files are served uncompressed by a local server, so the sizes are the ones of the files, not of what a compressing server would send.\n\n${table}\n`,
  );
}
