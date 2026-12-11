import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { EventScheduler, VirtualClock, runDiscreteEventSimulation } from "@scalelab/des-engine";
import { heapStats } from "bun:jsc";
import type { SimulationInput } from "@scalelab/simulation-core";

/**
 * Measures the event machinery of the discrete-event engine: how many objects each pending event
 * keeps alive, and how many events per second a whole simulation handles. Run with
 * `bun tests/benchmarks/des-events.bench.ts`. Options: `--json` prints the numbers as JSON (to
 * keep as a baseline), `--baseline <file>` adds the numbers of a baseline to the report and
 * `--write` records the report in docs/benchmarks/des-engine.md. Every number is a measurement
 * taken by this script on the machine that runs it.
 */
const PENDING_EVENTS = 300_000;
const MEMORY_RUNS = 7;
const THROUGHPUT_RUNS = 7;
const REPORT_PATH = new URL("../../docs/benchmarks/des-engine.md", import.meta.url);

interface Measurements {
  /** Objects the heap keeps for each scheduled event that has not happened yet. */
  readonly objectsPerPendingEvent: number;
  /** Events handled per second by a whole simulation. */
  readonly eventsPerSecond: number;
  readonly eventsInTheRun: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

declare const Bun: {
  gc(force: boolean): void;
  spawnSync(command: string[]): { stdout: { toString(): string } };
};

function collect(): void {
  // Several full collections in a row, so that what is going to be freed has been freed.
  for (let pass = 0; pass < 3; pass += 1) {
    Bun.gc(true);
  }
}

/** Objects kept alive by `PENDING_EVENTS` scheduled events, in a frame of its own so none is left over. */
function countObjectsForPendingEvents(): number {
  const scheduler = new EventScheduler({
    clock: new VirtualClock(),
    maxPendingEvents: 10_000_000,
  });
  collect();
  const before = heapStats().objectCount;
  for (let index = 0; index < PENDING_EVENTS; index += 1) {
    scheduler.scheduleAt(index, { type: "cpu-complete", callId: index });
  }
  collect();
  const after = heapStats().objectCount;
  if (scheduler.pendingCount !== PENDING_EVENTS) {
    throw new Error("The scheduler lost events.");
  }
  return (after - before) / PENDING_EVENTS;
}

/**
 * Objects the heap keeps alive for each event waiting to happen, counted by the runtime. Each
 * count is taken by a process of its own: in one process the runtime does not always release the
 * objects of the run before, which would hide what a run keeps.
 */
function measureObjectsPerPendingEvent(): number {
  const counts = Array.from({ length: MEMORY_RUNS }, () => {
    const child = Bun.spawnSync([
      process.execPath,
      fileURLToPath(import.meta.url),
      "--count-objects",
    ]);
    return Number(child.stdout.toString().trim());
  });
  return median(counts);
}

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const connection = {
  protocol: "http",
  latencyMs: 1,
  timeoutMs: null,
  maxRetries: 0,
  retryBackoff: "none",
  retryBackoffBaseMs: 0,
  retryJitterRatio: 0,
  propagateDeadline: false,
} as const;

/** A client calling two application servers in a row, 1,000 requests per second for 60 s. */
function createSimulation(): SimulationInput {
  const server = (id: string) => ({
    ...base,
    id,
    kind: "application-server" as const,
    replicas: 1,
    coresPerReplica: 8,
    maxConcurrencyPerReplica: 1000,
    maxQueueLengthPerReplica: 1000,
  });
  return {
    nodes: [{ ...base, id: "client", kind: "traffic-generator" }, server("a"), server("b")],
    edges: [
      { id: "e1", sourceNodeId: "client", targetNodeId: "a", connection },
      { id: "e2", sourceNodeId: "a", targetNodeId: "b", connection },
    ],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 5000,
        steps: [
          { nodeId: "a" as never, cpuTimeMs: 3, diskIops: 0, connectionHoldTimeMs: 0 },
          { nodeId: "b" as never, cpuTimeMs: 3, diskIops: 0, connectionHoldTimeMs: 0 },
        ],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 1000 },
      durationMs: 60_000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

function measureThroughput(): { eventsPerSecond: number; events: number } {
  const input = createSimulation();
  runDiscreteEventSimulation(input);
  const rates: number[] = [];
  let events = 0;
  for (let run = 0; run < THROUGHPUT_RUNS; run += 1) {
    const started = performance.now();
    const result = runDiscreteEventSimulation(input);
    const seconds = (performance.now() - started) / 1000;
    events = result.eventsProcessed;
    rates.push(result.eventsProcessed / seconds);
  }
  return { eventsPerSecond: median(rates), events };
}

function measure(): Measurements {
  // The memory is counted first, on a fresh heap: the runtime counts objects more faithfully then.
  const objectsPerPendingEvent = measureObjectsPerPendingEvent();
  const throughput = measureThroughput();
  return {
    objectsPerPendingEvent,
    eventsPerSecond: throughput.eventsPerSecond,
    eventsInTheRun: throughput.events,
  };
}

function report(now: Measurements, baseline: Measurements | null): string {
  const processor = cpus()[0]?.model ?? "unknown";
  const rows: [string, string, string][] = [
    [
      "Objects kept alive per pending event",
      baseline === null ? "-" : baseline.objectsPerPendingEvent.toFixed(2),
      now.objectsPerPendingEvent.toFixed(2),
    ],
    [
      "Events handled per second (whole simulation)",
      baseline === null ? "-" : Math.round(baseline.eventsPerSecond).toLocaleString("en-US"),
      Math.round(now.eventsPerSecond).toLocaleString("en-US"),
    ],
  ];
  return `# Discrete-event engine benchmark

**Measured** by \`bun tests/benchmarks/des-events.bench.ts --write\`. The numbers describe one machine on one day: compare runs from the same machine, never absolute values from different ones.

- Date: ${new Date().toISOString().slice(0, 10)}
- Processor: ${processor} (${String(cpus().length)} logical processors)
- Memory: ${(totalmem() / 1024 ** 3).toFixed(1)} GiB
- System: ${platform()} ${release()} (${arch()})
- Runtime: Bun ${(process.versions as Record<string, string | undefined>)["bun"] ?? "?"}
- Memory method: ${String(PENDING_EVENTS)} events scheduled at distinct times, the number of live objects counted by the runtime (\`heapStats().objectCount\` of \`bun:jsc\`) after full collections, before and after, median of ${String(MEMORY_RUNS)} runs after one that warms up. It is what the scheduler keeps alive for each event that is waiting.
- Throughput method: a client calling two application servers in a row, 1,000 requests per second for 60 virtual seconds (${String(now.eventsInTheRun)} events), one warm-up run and the median of ${String(THROUGHPUT_RUNS)} timed with \`performance.now()\`.

| Measure | Before | After |
| --- | --- | --- |
${rows.map((row) => `| ${row.join(" | ")} |`).join("\n")}

The benchmark covers the event queue and a small simulation. It says nothing about larger architectures or about the hybrid engine.
`;
}

const arguments_ = process.argv.slice(2);
if (arguments_.includes("--count-objects")) {
  // Run by the measurement above, in a process of its own.
  countObjectsForPendingEvents();
  process.stdout.write(`${String(countObjectsForPendingEvents())}\n`);
  process.exit(0);
}
const baselineIndex = arguments_.indexOf("--baseline");
const baselinePath = baselineIndex >= 0 ? arguments_[baselineIndex + 1] : undefined;
const current = measure();

if (arguments_.includes("--json")) {
  process.stdout.write(`${JSON.stringify(current)}\n`);
} else {
  const baseline =
    baselinePath === undefined
      ? null
      : (JSON.parse(readFileSync(baselinePath, "utf8")) as Measurements);
  const text = report(current, baseline);
  process.stdout.write(`${text}\n`);
  if (arguments_.includes("--write")) {
    writeFileSync(REPORT_PATH, text);
  }
}
