import { writeFileSync } from "node:fs";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { analyzeArchitecture } from "@scalelab/analytical-engine";
import type { SimulationInput } from "@scalelab/simulation-core";

/**
 * Measures how long the analytical engine takes on synthetic architectures of growing size.
 * Run with `bun run benchmark`; add `--write` to record the result in
 * docs/benchmarks/analytical-engine.md. Nothing here is estimated: every number printed or
 * recorded is a measurement taken by this script on the machine that runs it.
 */
const WARM_UP_RUNS = 5;
const MEASURED_RUNS = 30;
const SIZES = [10, 50, 100, 250, 500] as const;
const REPORT_PATH = new URL("../../docs/benchmarks/analytical-engine.md", import.meta.url);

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
const edge = (source: string, target: string) => ({
  id: `${source}-${target}`,
  sourceNodeId: source,
  targetNodeId: target,
  connection,
});

/**
 * A chain of `depth` application servers that ends at a database, with a cache beside the first
 * server and a second request class that publishes to a queue consumed by a worker. Every
 * server is a node, so the size of the architecture is about `depth + 5`.
 */
function createArchitecture(depth: number): SimulationInput {
  const servers = Array.from({ length: depth }, (_unused, index) => `api-${index + 1}`);
  const nodes: SimulationInput["nodes"] = [
    { ...base, id: "client", hostId: null, kind: "traffic-generator" },
    ...servers.map((id) => ({
      ...base,
      id,
      hostId: null,
      kind: "application-server" as const,
      replicas: 3,
      coresPerReplica: 2,
      maxConcurrencyPerReplica: 200,
      maxQueueLengthPerReplica: 50,
    })),
    {
      ...base,
      id: "cache",
      hostId: null,
      kind: "cache",
      keyspaceSize: 1_000_000,
      zipfExponent: 0.99,
      itemSizeBytes: 1000,
      memoryBytes: 1e8,
      ttlMs: 300_000,
    },
    {
      ...base,
      id: "db",
      hostId: null,
      kind: "sql-database",
      maxConnections: 500,
      cpuCores: 16,
      diskIops: 20_000,
      storageBytes: 1e12,
    },
    {
      ...base,
      id: "queue",
      hostId: null,
      kind: "message-queue",
      maxMessages: 100_000,
      retentionMs: 600_000,
    },
    {
      ...base,
      id: "worker",
      hostId: null,
      kind: "worker",
      replicas: 4,
      coresPerReplica: 2,
      concurrencyPerReplica: 20,
    },
  ];
  const edges = [
    edge("client", "api-1"),
    ...servers.slice(1).map((id, index) => edge(`api-${index + 1}`, id)),
    edge("api-1", "cache"),
    edge(servers.at(-1) ?? "api-1", "db"),
    edge("api-1", "queue"),
    edge("queue", "worker"),
    edge("worker", "db"),
  ];
  const step = (nodeId: string, cpuTimeMs: number, holdMs = 0) => ({
    nodeId: nodeId as never,
    cpuTimeMs,
    diskIops: 0,
    connectionHoldTimeMs: holdMs,
  });
  return {
    nodes,
    edges,
    requestClasses: [
      {
        id: "read" as never,
        name: "Read",
        clientTimeoutMs: 2000,
        steps: [
          step("api-1", 2),
          step("cache", 0.1),
          ...servers.slice(1).map((id) => step(id, 1)),
          step("db", 2, 4),
        ],
      },
      {
        id: "order" as never,
        name: "Order",
        clientTimeoutMs: 2000,
        steps: [step("api-1", 3), step("queue", 0.2), step("worker", 10), step("db", 3, 8)],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 2000 },
      durationMs: 60_000,
      classMix: [
        { requestClassId: "read" as never, weight: 9 },
        { requestClassId: "order" as never, weight: 1 },
      ],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

function summarize(samplesMs: readonly number[]): { median: number; min: number; max: number } {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? (sorted[middle] ?? 0)
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  return { median, min: sorted[0] ?? 0, max: sorted.at(-1) ?? 0 };
}

interface Row {
  readonly depth: number;
  readonly nodes: number;
  readonly median: number;
  readonly min: number;
  readonly max: number;
}

function measure(depth: number): Row {
  const input = createArchitecture(depth);
  for (let run = 0; run < WARM_UP_RUNS; run += 1) {
    analyzeArchitecture(input);
  }
  const samples: number[] = [];
  for (let run = 0; run < MEASURED_RUNS; run += 1) {
    const start = performance.now();
    analyzeArchitecture(input);
    samples.push(performance.now() - start);
  }
  return { depth, nodes: input.nodes.length, ...summarize(samples) };
}

function describeMachine(): string[] {
  const processors = cpus();
  const bunVersion = process.versions["bun"];
  const runtime = bunVersion === undefined ? `Node ${process.version}` : `Bun ${bunVersion}`;
  return [
    `- Processor: ${processors[0]?.model ?? "unknown"} (${processors.length} logical processors)`,
    `- Memory: ${(totalmem() / 1024 ** 3).toFixed(1)} GiB`,
    `- System: ${platform()} ${release()} (${arch()})`,
    `- Runtime: ${runtime}`,
  ];
}

const format = (value: number) => value.toFixed(2);

const rows = SIZES.map(measure);
const machine = describeMachine();
const date = new Date().toISOString().slice(0, 10);
const table = [
  "| Application servers in the chain | Nodes | Median (ms) | Fastest (ms) | Slowest (ms) |",
  "| --- | --- | --- | --- | --- |",
  ...rows.map(
    (row) =>
      `| ${row.depth} | ${row.nodes} | ${format(row.median)} | ${format(row.min)} | ${format(row.max)} |`,
  ),
];

process.stdout.write(
  `${["Analytical engine benchmark", `Date: ${date}`, ...machine, "", ...table].join("\n")}\n`,
);

if (process.argv.includes("--write")) {
  const report = [
    "# Analytical engine benchmark",
    "",
    "Baseline **measured** by `bun run benchmark --write`. The numbers describe one machine on one day: compare runs from the same machine, never absolute values from different ones.",
    "",
    `- Date: ${date}`,
    ...machine,
    `- Method: ${WARM_UP_RUNS} warm-up runs and ${MEASURED_RUNS} measured runs per size, timed with \`performance.now()\`, one analysis per run.`,
    "- Workload: a chain of application servers ending at a database, a cache beside the first server, a second request class that publishes to a queue consumed by a worker, 2000 requests per second at the peak.",
    "",
    ...table,
    "",
    "The benchmark measures the analytical engine only (no interface, no worker messaging). It does not measure, and says nothing about, the discrete-event or hybrid engines.",
    "",
  ].join("\n");
  writeFileSync(REPORT_PATH, report);
  process.stdout.write("Report written to docs/benchmarks/analytical-engine.md\n");
}
