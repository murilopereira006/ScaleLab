import { defineArchitectureTemplate } from "@scalelab/application";
import { constantWorkload, edge, node, positionsOf, step, type NodeSpec } from "./builders";

const nodes: readonly NodeSpec[] = [
  { id: "users", type: "traffic-generator", name: "Users", config: {}, x: 0, y: 120 },
  {
    id: "api",
    type: "application-server",
    name: "API",
    config: {
      replicas: 2,
      coresPerReplica: 2,
      maxConcurrencyPerReplica: 100,
      maxQueueLengthPerReplica: 200,
    },
    x: 280,
    y: 120,
    systems: ["catalog"],
  },
  {
    id: "cache",
    type: "cache",
    name: "Cache",
    config: {
      keyspaceSize: 1_000_000,
      zipfExponent: 0.99,
      itemSizeBytes: 1024,
      memoryBytes: 268_435_456,
      ttlMs: 300_000,
    },
    x: 580,
    y: 20,
    systems: ["catalog"],
  },
  {
    id: "db",
    type: "sql-database",
    name: "Database",
    config: { maxConnections: 50, cpuCores: 2, diskIops: 3000, storageBytes: 53_687_091_200 },
    x: 580,
    y: 220,
    systems: ["catalog"],
  },
];

/** Cache-aside: ask the cache first and go to the database only on a miss. */
export const cacheAsideTemplate = defineArchitectureTemplate({
  id: "cache-aside",
  version: 1,
  title: { en: "Cache-aside", "pt-BR": "Cache-aside" },
  summary: {
    en: "A read-heavy API with a cache in front of the database: a hit answers from memory, a miss pays for the database.",
    "pt-BR":
      "Uma API com muita leitura e um cache na frente do banco: um acerto responde da memória, um erro paga o banco.",
  },
  learningGoals: [
    {
      en: "See how the hit ratio decides the load on the database, and how it starts low while the cache is cold.",
      "pt-BR":
        "Ver como a taxa de acerto decide a carga no banco, e como ela começa baixa enquanto o cache está frio.",
    },
    {
      en: "Try a smaller or larger cache and read the cost of memory against the load it takes off the database.",
      "pt-BR":
        "Experimentar um cache menor ou maior e ler o custo da memória contra a carga que ele tira do banco.",
    },
  ],
  draft: {
    name: "Cache-aside",
    architecture: {
      name: "Cache-aside",
      systems: [{ id: "catalog", name: "Catalog" }],
      nodes: nodes.map(node),
      edges: [
        edge("e1", ["users", "requests"], ["api", "requests"]),
        edge("e2", ["api", "cache-lookups"], ["cache", "lookups"]),
        edge("e3", ["api", "queries"], ["db", "queries"]),
      ],
    },
    requestClasses: [
      {
        id: "read",
        name: "Read an item",
        clientTimeoutMs: 2000,
        steps: [
          step("api", 3),
          step("cache", 0.2),
          step("db", 4, { queryType: "point-read", diskIops: 1 }),
        ],
      },
    ],
    workload: constantWorkload("read", 400),
    seed: 1,
    interventions: [],
    layout: positionsOf(nodes),
  },
});
