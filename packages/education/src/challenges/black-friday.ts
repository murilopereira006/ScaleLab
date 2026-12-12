import { DEFAULT_COST_ASSUMPTIONS } from "@scalelab/application";
import { edge, node, positionsOf, step, type NodeSpec } from "../templates/builders";
import { defineChallenge } from "./challenge";

const nodes: readonly NodeSpec[] = [
  { id: "shoppers", type: "traffic-generator", name: "Shoppers", config: {}, x: 0, y: 100 },
  {
    id: "web",
    type: "application-server",
    name: "Store front",
    config: {
      replicas: 2,
      coresPerReplica: 2,
      maxConcurrencyPerReplica: 200,
      maxQueueLengthPerReplica: 400,
    },
    x: 300,
    y: 100,
    systems: ["store"],
  },
  {
    id: "db",
    type: "sql-database",
    name: "Catalog and orders",
    config: { maxConnections: 60, cpuCores: 4, diskIops: 3000, storageBytes: 53_687_091_200 },
    x: 600,
    y: 100,
    systems: ["store"],
  },
];

/**
 * A store on the biggest sales day: for half a minute the traffic is six times the usual. Almost
 * every request browses the catalog, which the same few popular items dominate, and a few buy.
 * Buying a bigger everything fits no budget, and the store is idle the rest of the year.
 */
export const blackFridayChallenge = defineChallenge({
  id: "black-friday",
  version: 1,
  title: { en: "Black Friday", "pt-BR": "Black Friday" },
  story: {
    en: "It is the biggest sales day of the year. For a short while the traffic is six times the usual, and almost everyone is browsing the same popular items. Keep the store fast and the orders safe, without paying all year for capacity you use for half a minute.",
    "pt-BR":
      "É o maior dia de vendas do ano. Por um curto período o tráfego é seis vezes o normal, e quase todo mundo olha os mesmos itens populares. Mantenha a loja rápida e os pedidos seguros, sem pagar o ano inteiro por uma capacidade que você usa por meio minuto.",
  },
  scenario: {
    name: "Black Friday",
    architecture: {
      name: "Black Friday",
      systems: [{ id: "store", name: "Store" }],
      nodes: nodes.map(node),
      edges: [
        edge("e1", ["shoppers", "requests"], ["web", "requests"]),
        edge("e2", ["web", "queries"], ["db", "queries"]),
      ],
    },
    requestClasses: [
      {
        id: "browse",
        name: "Browse the catalog",
        clientTimeoutMs: 1500,
        steps: [step("web", 4), step("db", 5, { queryType: "point-read", diskIops: 1 })],
      },
      {
        id: "buy",
        name: "Place an order",
        clientTimeoutMs: 3000,
        steps: [step("web", 8), step("db", 12, { queryType: "write", diskIops: 3 })],
      },
    ],
    workload: {
      profile: {
        kind: "spike",
        baseRequestsPerSecond: 150,
        peakRequestsPerSecond: 900,
        spikeStartMs: 30_000,
        spikeDurationMs: 30_000,
      },
      durationMs: 90_000,
      classMix: [
        { requestClassId: "browse", weight: 19 },
        { requestClassId: "buy", weight: 1 },
      ],
      arrivalModel: "poisson",
    },
    seed: 41,
    interventions: [],
    layout: positionsOf(nodes),
  },
  objectives: {
    kind: "all",
    id: "black-friday-goal",
    name: "Black Friday goal",
    parts: [
      {
        kind: "objective",
        id: "p95",
        name: "95% of requests in 400 ms",
        metric: "latency-p95-ms",
        target: 400,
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
  budget: { limit: 520, currency: "USD" },
  costSettings: {
    catalogId: "aws-us-east-1",
    region: "us-east-1",
    assumptions: {
      ...DEFAULT_COST_ASSUMPTIONS,
      bytesPerResponse: 4 * 1024,
      includedIops: 3000,
      // A year of ordinary days and one very busy one, seen over a month.
      loadProfile: [
        { shareOfPeriod: 0.97, loadFraction: 0.1 },
        { shareOfPeriod: 0.03, loadFraction: 1 },
      ],
    },
  },
  hints: [
    {
      en: "Find the component that saturates first when the traffic is six times the usual.",
      "pt-BR": "Ache o componente que satura primeiro quando o tráfego é seis vezes o normal.",
    },
    {
      en: "Nine of ten requests read the same few popular items: do they all need to reach the database?",
      "pt-BR":
        "Nove de cada dez requisições leem os mesmos poucos itens populares: todas precisam chegar ao banco?",
    },
    {
      en: "Compare the price of more cores for the whole month with the price of a cache that answers most reads.",
      "pt-BR":
        "Compare o preço de mais núcleos pelo mês inteiro com o de um cache que responde a maioria das leituras.",
    },
  ],
});
