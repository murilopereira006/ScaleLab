import { defineArchitectureTemplate } from "@scalelab/application";
import { constantWorkload, edge, node, positionsOf, step, type NodeSpec } from "./builders";

const nodes: readonly NodeSpec[] = [
  { id: "users", type: "traffic-generator", name: "Users", config: {}, x: 0, y: 80 },
  {
    id: "app",
    type: "application-server",
    name: "Monolith",
    config: {
      replicas: 1,
      coresPerReplica: 2,
      maxConcurrencyPerReplica: 100,
      maxQueueLengthPerReplica: 200,
    },
    x: 300,
    y: 80,
    systems: ["app"],
  },
  {
    id: "db",
    type: "sql-database",
    name: "Database",
    config: { maxConnections: 50, cpuCores: 2, diskIops: 3000, storageBytes: 21_474_836_480 },
    x: 600,
    y: 80,
    systems: ["app"],
  },
];

/** The smallest useful architecture: one application server and one database. */
export const simpleMonolithTemplate = defineArchitectureTemplate({
  id: "simple-monolith",
  version: 1,
  title: { en: "Simple monolith", "pt-BR": "Monólito simples" },
  summary: {
    en: "One application server and one database. The starting point of almost every system, and the one with the fewest places to look when something is slow.",
    "pt-BR":
      "Um servidor de aplicação e um banco de dados. O ponto de partida de quase todo sistema, e o que tem menos lugares para olhar quando algo está lento.",
  },
  learningGoals: [
    {
      en: "Find the bottleneck: which of the two saturates first as the load grows.",
      "pt-BR": "Achar o gargalo: qual dos dois satura primeiro quando a carga cresce.",
    },
    {
      en: "See that every request depends on both, so the whole fails if either does.",
      "pt-BR": "Ver que toda requisição depende dos dois, então tudo falha se qualquer um falhar.",
    },
  ],
  draft: {
    name: "Simple monolith",
    architecture: {
      name: "Simple monolith",
      systems: [{ id: "app", name: "Application" }],
      nodes: nodes.map(node),
      edges: [
        edge("e1", ["users", "requests"], ["app", "requests"]),
        edge("e2", ["app", "queries"], ["db", "queries"]),
      ],
    },
    requestClasses: [
      {
        id: "page",
        name: "Page view",
        clientTimeoutMs: 2000,
        steps: [step("app", 8), step("db", 4, { queryType: "point-read", diskIops: 1 })],
      },
    ],
    workload: constantWorkload("page", 150),
    seed: 1,
    interventions: [],
    layout: positionsOf(nodes),
  },
});
