import { defineArchitectureTemplate } from "@scalelab/application";
import { constantWorkload, edge, node, positionsOf, step, type NodeSpec } from "./builders";

const nodes: readonly NodeSpec[] = [
  { id: "visitors", type: "traffic-generator", name: "Visitors", config: {}, x: 0, y: 80 },
  {
    id: "home",
    type: "physical-server",
    name: "Home server",
    config: {
      cpuCores: 4,
      memoryBytes: 8_589_934_592,
      diskCapacityBytes: 256_000_000_000,
      diskIops: 2000,
      networkBandwidthBitsPerSecond: 100_000_000,
    },
    x: 280,
    y: 0,
  },
  {
    id: "site",
    type: "application-server",
    name: "Site",
    config: {
      replicas: 1,
      coresPerReplica: 2,
      maxConcurrencyPerReplica: 50,
      maxQueueLengthPerReplica: 100,
    },
    x: 320,
    y: 80,
    hostId: "home",
    systems: ["blog"],
  },
  {
    id: "db",
    type: "sql-database",
    name: "Database",
    config: { maxConnections: 20, cpuCores: 1, diskIops: 1000, storageBytes: 10_737_418_240 },
    x: 320,
    y: 200,
    hostId: "home",
    systems: ["blog"],
  },
];

/** Everything on one machine at home: the site and its database share the same cores and disk. */
export const homeServerTemplate = defineArchitectureTemplate({
  id: "home-server",
  version: 1,
  title: { en: "Home server", "pt-BR": "Servidor doméstico" },
  summary: {
    en: "A small site and its database on one machine in a closet: they share its cores and its disk, so one can starve the other.",
    "pt-BR":
      "Um site pequeno e seu banco de dados em uma máquina no armário: eles dividem os núcleos e o disco, então um pode esfomear o outro.",
  },
  learningGoals: [
    {
      en: "See components that live on the same host compete for the same cores.",
      "pt-BR": "Ver componentes que moram no mesmo host disputarem os mesmos núcleos.",
    },
    {
      en: "Compare the cost of owning the machine with renting the same capacity in the cloud.",
      "pt-BR": "Comparar o custo de ter a máquina com o de alugar a mesma capacidade na nuvem.",
    },
  ],
  draft: {
    name: "Home server",
    architecture: {
      name: "Home server",
      systems: [{ id: "blog", name: "Blog" }],
      nodes: nodes.map(node),
      edges: [
        edge("e1", ["visitors", "requests"], ["site", "requests"]),
        edge("e2", ["site", "queries"], ["db", "queries"]),
      ],
    },
    requestClasses: [
      {
        id: "visit",
        name: "Visit a page",
        clientTimeoutMs: 3000,
        steps: [step("site", 10), step("db", 5, { queryType: "point-read", diskIops: 1 })],
      },
    ],
    workload: constantWorkload("visit", 30),
    seed: 1,
    interventions: [],
    layout: positionsOf(nodes),
  },
});
