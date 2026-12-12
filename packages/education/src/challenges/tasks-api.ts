import { DEFAULT_COST_ASSUMPTIONS } from "@scalelab/application";
import { edge, node, positionsOf, step, type NodeSpec } from "../templates/builders";
import { defineChallenge } from "./challenge";

const nodes: readonly NodeSpec[] = [
  { id: "users", type: "traffic-generator", name: "Users", config: {}, x: 0, y: 100 },
  {
    id: "api",
    type: "application-server",
    name: "Tasks API",
    config: {
      replicas: 2,
      coresPerReplica: 2,
      maxConcurrencyPerReplica: 100,
      maxQueueLengthPerReplica: 200,
    },
    x: 300,
    y: 100,
    systems: ["tasks"],
  },
  {
    id: "db",
    type: "sql-database",
    name: "Tasks database",
    config: { maxConnections: 8, cpuCores: 4, diskIops: 3000, storageBytes: 21_474_836_480 },
    x: 600,
    y: 100,
    systems: ["tasks"],
  },
];

/**
 * A task-list API whose database has plenty of CPU and still falls behind: a few slow report
 * requests hold the few connections the pool has, and everyone else waits for one. Adding servers
 * does not help, because the servers are not the ones waiting.
 */
export const tasksApiChallenge = defineChallenge({
  id: "tasks-api",
  version: 1,
  title: { en: "Tasks API", "pt-BR": "API de tarefas" },
  story: {
    en: "Your tasks API is mostly small reads and writes, with a few reports that keep a database connection for a long time. The database is barely using its cores, yet people complain that the app hangs and some requests fail. Find what is really running out.",
    "pt-BR":
      "Sua API de tarefas é feita de pequenas leituras e escritas, com alguns relatórios que seguram uma conexão do banco por muito tempo. O banco quase não usa seus núcleos, e mesmo assim as pessoas reclamam que o app trava e algumas requisições falham. Descubra o que realmente está acabando.",
  },
  scenario: {
    name: "Tasks API",
    architecture: {
      name: "Tasks API",
      systems: [{ id: "tasks", name: "Tasks" }],
      nodes: nodes.map(node),
      edges: [
        edge("e1", ["users", "requests"], ["api", "requests"]),
        edge("e2", ["api", "queries"], ["db", "queries"]),
      ],
    },
    requestClasses: [
      {
        id: "list",
        name: "List tasks",
        clientTimeoutMs: 1500,
        steps: [
          step("api", 3),
          { ...step("db", 3, { queryType: "point-read", diskIops: 1 }), connectionHoldTimeMs: 20 },
        ],
      },
      {
        id: "update",
        name: "Update a task",
        clientTimeoutMs: 1500,
        steps: [
          step("api", 4),
          { ...step("db", 6, { queryType: "write", diskIops: 2 }), connectionHoldTimeMs: 25 },
        ],
      },
      {
        id: "report",
        name: "Weekly report",
        clientTimeoutMs: 3000,
        steps: [
          step("api", 5),
          {
            ...step("db", 40, { queryType: "range-read", diskIops: 10 }),
            connectionHoldTimeMs: 400,
          },
        ],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 200 },
      durationMs: 60_000,
      classMix: [
        { requestClassId: "list", weight: 70 },
        { requestClassId: "update", weight: 25 },
        { requestClassId: "report", weight: 5 },
      ],
      arrivalModel: "poisson",
    },
    seed: 31,
    interventions: [],
    layout: positionsOf(nodes),
  },
  objectives: {
    kind: "all",
    id: "tasks-api-goal",
    name: "Tasks API goal",
    parts: [
      {
        kind: "objective",
        id: "p95",
        name: "95% of requests in 600 ms",
        metric: "latency-p95-ms",
        target: 600,
      },
      {
        kind: "objective",
        id: "errors",
        name: "At most 1% errors",
        metric: "error-ratio",
        target: 0.01,
      },
    ],
  },
  budget: { limit: 420, currency: "USD" },
  costSettings: {
    catalogId: "aws-us-east-1",
    region: "us-east-1",
    assumptions: {
      ...DEFAULT_COST_ASSUMPTIONS,
      bytesPerResponse: 2 * 1024,
      includedIops: 3000,
      loadProfile: [
        { shareOfPeriod: 0.6, loadFraction: 0.2 },
        { shareOfPeriod: 0.4, loadFraction: 1 },
      ],
    },
  },
  hints: [
    {
      en: "Compare the use of the database cores with the use of its connections: which one is full?",
      "pt-BR": "Compare o uso dos núcleos do banco com o uso das suas conexões: qual está cheio?",
    },
    {
      en: "A report keeps its connection for 400 ms. At five reports in a hundred requests, how many connections do they hold on average?",
      "pt-BR":
        "Um relatório segura a conexão por 400 ms. Com cinco relatórios a cada cem requisições, quantas conexões eles seguram em média?",
    },
    {
      en: "More API servers do not help, since the servers are not the ones waiting. Look at the settings of the database.",
      "pt-BR":
        "Mais servidores de API não ajudam, já que não são eles que esperam. Olhe as configurações do banco.",
    },
  ],
});
