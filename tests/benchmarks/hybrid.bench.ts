import { writeFileSync } from "node:fs";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { runHybridSimulation } from "@scalelab/hybrid-engine";
import type { SimulationInput } from "@scalelab/simulation-core";

/**
 * Measures how long the hybrid engine takes on one architecture at growing request rates, up to
 * one million requests per second of modeled traffic. Run with
 * `bun tests/benchmarks/hybrid.bench.ts`; add `--write` to record the report in
 * docs/benchmarks/hybrid-engine.md. Every number is a measurement taken by this script on the
 * machine that runs it. Nothing says what the engine would do on other machines, other
 * architectures or when the busy region is larger.
 */
const RATES = [1000, 10_000, 100_000, 1_000_000] as const;
const DURATION_MS = 60_000;
/** Share of the requests that write, and so reach the database, which is the busy part. */
const WRITE_SHARE = 0.003;
const WARM_UP_RUNS = 1;
const MEASURED_RUNS = 5;
const REPORT_PATH = new URL("../../docs/benchmarks/hybrid-engine.md", import.meta.url);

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
const link = (source: string, target: string) => ({
  id: `${source}-${target}`,
  sourceNodeId: source,
  targetNodeId: target,
  connection,
});

/**
 * Reads go to a large fleet of servers that is far from busy; writes, which are a small share of
 * the traffic, go to their own servers and to a database that is busy. The reads are a flow and
 * the writes, with the database and the servers next to it, are simulated request by request.
 */
function createArchitecture(ratePerSecond: number): SimulationInput {
  const readReplicas = Math.max(
    1,
    Math.ceil((ratePerSecond * (1 - WRITE_SHARE) * 0.0005) / 8 / 0.4),
  );
  const step = (nodeId: string, cpuTimeMs: number) => ({
    nodeId: nodeId as never,
    cpuTimeMs,
    diskIops: 0,
    connectionHoldTimeMs: 0,
  });
  const writeRate = ratePerSecond * WRITE_SHARE;
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      { ...base, id: "lb", kind: "load-balancer", strategy: "round-robin" },
      {
        ...base,
        id: "api-read",
        kind: "application-server",
        replicas: readReplicas,
        coresPerReplica: 8,
        maxConcurrencyPerReplica: 1000,
        maxQueueLengthPerReplica: 1000,
      },
      {
        ...base,
        id: "api-write",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: Math.max(8, Math.ceil(writeRate * 0.001 * 3)),
        maxConcurrencyPerReplica: 5000,
        maxQueueLengthPerReplica: 5000,
      },
      {
        ...base,
        id: "db",
        kind: "sql-database",
        maxConnections: 2000,
        // 4 ms of CPU per write at 75% of the cores.
        cpuCores: Math.max(1, Math.ceil((writeRate * 0.004) / 0.75)),
        diskIops: 10_000_000,
        storageBytes: 1e13,
      },
    ],
    edges: [
      link("client", "lb"),
      link("lb", "api-read"),
      link("lb", "api-write"),
      link("api-write", "db"),
    ],
    requestClasses: [
      {
        id: "read" as never,
        name: "read",
        clientTimeoutMs: 5000,
        steps: [step("api-read", 0.5)],
      },
      {
        id: "write" as never,
        name: "write",
        clientTimeoutMs: 5000,
        steps: [step("api-write", 1), step("db", 4)],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: ratePerSecond },
      durationMs: DURATION_MS,
      classMix: [
        { requestClassId: "read" as never, weight: 1 - WRITE_SHARE },
        { requestClassId: "write" as never, weight: WRITE_SHARE },
      ],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

interface Row {
  readonly ratePerSecond: number;
  readonly modeledRequests: number;
  readonly discreteNodes: number;
  readonly fluidNodes: number;
  readonly regionRequests: number;
  readonly regionEvents: number;
  readonly medianSeconds: number;
  readonly fastestSeconds: number;
  readonly slowestSeconds: number;
}

function measure(ratePerSecond: number): Row {
  const input = createArchitecture(ratePerSecond);
  for (let run = 0; run < WARM_UP_RUNS; run += 1) {
    runHybridSimulation(input);
  }
  const seconds: number[] = [];
  let last = runHybridSimulation(input);
  for (let run = 0; run < MEASURED_RUNS; run += 1) {
    const started = performance.now();
    last = runHybridSimulation(input);
    seconds.push((performance.now() - started) / 1000);
  }
  seconds.sort((a, b) => a - b);
  const modes = [...last.plan.modes.values()];
  return {
    ratePerSecond,
    modeledRequests: last.classes.reduce((sum, entry) => sum + entry.requests, 0),
    discreteNodes: modes.filter((mode) => mode === "discrete").length,
    fluidNodes: modes.filter((mode) => mode === "fluid").length,
    regionRequests: last.regionSegments.reduce(
      (sum, segment) => sum + segment.classes.reduce((inner, entry) => inner + entry.arrived, 0),
      0,
    ),
    regionEvents: last.regionSegments.reduce((sum, segment) => sum + segment.eventsProcessed, 0),
    medianSeconds: seconds[Math.floor(seconds.length / 2)] ?? 0,
    fastestSeconds: seconds[0] ?? 0,
    slowestSeconds: seconds.at(-1) ?? 0,
  };
}

function report(rows: readonly Row[]): string {
  const processor = cpus()[0]?.model ?? "unknown";
  const format = (value: number) => Math.round(value).toLocaleString("en-US");
  const table = rows
    .map(
      (row) =>
        `| ${format(row.ratePerSecond)} | ${format(row.modeledRequests)} | ${String(row.fluidNodes)} / ${String(row.discreteNodes)} | ${format(row.regionRequests)} | ${format(row.regionEvents)} | ${row.medianSeconds.toFixed(2)} | ${row.fastestSeconds.toFixed(2)} | ${row.slowestSeconds.toFixed(2)} |`,
    )
    .join("\n");
  return `# Hybrid engine benchmark

**Measured** by \`bun tests/benchmarks/hybrid.bench.ts --write\`. The numbers describe one machine on one day: compare runs from the same machine, never absolute values from different ones.

- Date: ${new Date().toISOString().slice(0, 10)}
- Processor: ${processor} (${String(cpus().length)} logical processors)
- Memory: ${(totalmem() / 1024 ** 3).toFixed(1)} GiB
- System: ${platform()} ${release()} (${arch()})
- Runtime: Bun ${(process.versions as Record<string, string | undefined>)["bun"] ?? "?"}
- Method: ${String(WARM_UP_RUNS)} warm-up run and ${String(MEASURED_RUNS)} measured runs per rate, timed with \`performance.now()\`, each a whole run of ${String(DURATION_MS / 1000)} virtual seconds (steps of 100 ms).
- Architecture: a load balancer, a large fleet of servers for reads (sized to about 40% busy), servers of their own for writes, and a database that is about 75% busy. ${String(WRITE_SHARE * 100)}% of the requests are writes and reach the database; the rest are reads.

| Requests per second | Requests modeled in the run | Nodes fluid / discrete | Requests simulated one by one | Events of the discrete region | Median (s) | Fastest (s) | Slowest (s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
${table}

## What this says, and what it does not

- The traffic is **modeled**, not generated: reads, which are almost all of it, are an aggregated flow that costs the same at any rate. Only the writes and the nodes next to the busy database are simulated request by request, and that is the part that grows with the rate.
- The figure in the "one by one" column is the real size of the discrete work. A run in which most of the traffic reached a busy node would not be this cheap, and nothing here measures it.
- The time is for this architecture on this machine. It is not a statement about other architectures, other machines or about real traffic: the one-million-requests-per-second objective of the project refers to simulated traffic, and this is a measurement of one case of it.
`;
}

const rows = RATES.map((rate) => measure(rate));
const text = report(rows);
process.stdout.write(`${text}\n`);
if (process.argv.includes("--write")) {
  writeFileSync(REPORT_PATH, text);
}
